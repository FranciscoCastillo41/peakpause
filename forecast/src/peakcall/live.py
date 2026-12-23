from dataclasses import dataclass, replace
from typing import Any

import numpy as np
import pandas as pd

from peakcall import load_model, policy, store
from peakcall.correction import shift_chance
from peakcall.forecasts import Assessment, Forecasts, assess, predict_months, to_forecasts
from peakcall.load_model import Inputs
from peakcall.peak_day import Outlook, simulate_peak_chance
from peakcall.policy import Site
from peakcall.store import Demand
from peakcall.tables import ONE_DAY, ZONE, daily_peak, day_by_hour, values_on

# The backtest assumes the day before is known in full, so calls wait until most of it has happened.
EARLIEST_HOUR = 18
# One more than the hours left at 18:00, because the feed runs an hour behind.
MAX_ESTIMATED_HOURS = 24 - EARLIEST_HOUR + 1
# Enough months for a full year of finished forecast runs.
HISTORY = pd.DateOffset(months=14)


@dataclass(frozen=True)
class ReferenceSite:
    pause_cost_per_mwh: float
    rule_closeness: float
    ercot_rule_closeness: float


# Each rule setting was the best one for its cost in the backtest, so the live opponents are tough ones.
REFERENCE_SITES = {
    "cheap": ReferenceSite(pause_cost_per_mwh=40, rule_closeness=0.96, ercot_rule_closeness=0.98),
    "middle": ReferenceSite(pause_cost_per_mwh=100, rule_closeness=0.98, ercot_rule_closeness=1.0),
    "costly": ReferenceSite(pause_cost_per_mwh=250, rule_closeness=1.0, ercot_rule_closeness=1.02),
}


def call_tomorrow(
    demand: Demand, temperature: pd.DataFrame, now: pd.Timestamp, peak_value_per_mw: float
) -> dict[str, Any]:
    local = now.tz_convert(ZONE)
    if local.hour < EARLIEST_HOUR:
        raise ValueError(f"too early, wait until {EARLIEST_HOUR}:00 Central")
    today = local.tz_localize(None).normalize()
    tomorrow = today + ONE_DAY
    load, estimated_hours = fill_unmeasured_hours(demand, today)
    inputs = store.build_inputs(load, temperature, demand.ercot_day_ahead)
    # The model accepts a missing value here, so without this check it would quietly make a weaker call.
    if tomorrow not in inputs.ercot.index:
        raise ValueError(f"ERCOT's afternoon forecast for {tomorrow:%Y-%m-%d} is missing")
    ercot_day_ahead = values_on(inputs.ercot, tomorrow)
    raw = assess(_forecast(inputs, tomorrow), daily_peak(inputs.load), tomorrow)
    ours = replace(raw, chance=_correct(raw.chance))
    ercot = _ercot_outlook(demand.ercot_week, ours.outlook)
    # ERCOT's old forecasts are not archived, so the size of our own errors stands in for theirs.
    ercot_chance = _correct(simulate_peak_chance(ercot, ours.past_runs, ours.later_ratios))
    return {
        "day": f"{ours.outlook.day:%Y-%m-%d}",
        "made_at": local.isoformat(timespec="seconds"),
        "window_opens": _local_time(ours.outlook.day, ours.window_start).isoformat(),
        "window_start": ours.window_start,
        "ercot_window_start": policy.ercot_rule_window_start(ercot_day_ahead),
        "window_hours": policy.WINDOW_HOURS,
        "chance": round(ours.chance, 4),
        "ercot_chance": round(ercot_chance, 4),
        "forecast_peak_mw": round(float(ours.outlook.daily_peaks[0])),
        "ercot_forecast_peak_mw": round(float(ercot.daily_peaks[0])),
        "ercot_afternoon_peak_mw": round(float(ercot_day_ahead.max())),
        "month_high_mw": round(ours.outlook.month_high),
        "hours_of_today_estimated": estimated_hours,
        "peak_value_per_mw": peak_value_per_mw,
        "sites": {
            name: _call_site(reference, peak_value_per_mw, ours, ercot_chance, float(ercot_day_ahead.max()))
            for name, reference in REFERENCE_SITES.items()
        },
    }


def _correct(chance: float) -> float:
    return float(shift_chance(np.array([chance]), policy.CHANCE_SHIFT)[0])


def _call_site(
    reference: ReferenceSite,
    peak_value_per_mw: float,
    ours: Assessment,
    ercot_chance: float,
    ercot_peak: float,
) -> dict[str, Any]:
    site = Site(peak_value_per_mw, reference.pause_cost_per_mwh)
    forecast_peak, month_high = float(ours.outlook.daily_peaks[0]), ours.outlook.month_high
    return {
        "pause_cost_per_mwh": reference.pause_cost_per_mwh,
        "rule_closeness": reference.rule_closeness,
        "ercot_rule_closeness": reference.ercot_rule_closeness,
        "expected_net_per_mw": round(policy.expected_net_per_mw(ours.chance, site), 2),
        "pause": {
            "forecast": policy.should_pause(ours.chance, site),
            "ercot_forecast": policy.should_pause(ercot_chance, site),
            "simple_rule": policy.simple_rule_pauses(forecast_peak, month_high, reference.rule_closeness),
            "ercot_rule": policy.simple_rule_pauses(ercot_peak, month_high, reference.ercot_rule_closeness),
        },
    }


def fill_unmeasured_hours(demand: Demand, today: pd.Timestamp) -> tuple[pd.Series, int]:
    tomorrow = _local_time(today + ONE_DAY, 0)
    hours = pd.date_range(_local_time(today, 0), tomorrow, freq="h", inclusive="left").tz_convert("UTC")
    measured = demand.actual[demand.actual.index < tomorrow].dropna()
    missing = hours.difference(pd.DatetimeIndex(measured.index))
    if len(missing) > MAX_ESTIMATED_HOURS:
        raise ValueError(f"{len(missing)} hours of today's demand are missing, the feed looks stale")
    estimate = demand.ercot_today.reindex(missing)
    if estimate.isna().any():
        raise ValueError("ERCOT's forecast does not cover the rest of today")
    return pd.concat([measured, estimate]).sort_index(), len(missing)


def _forecast(inputs: Inputs, day: pd.Timestamp) -> Forecasts:
    rows = load_model.build_rows(inputs)
    dates = pd.DatetimeIndex(rows.index.get_level_values(0))
    past, coming = rows[dates < day], rows[dates >= day]
    first, last = (day - HISTORY).to_period("M"), (day - ONE_DAY).to_period("M")
    past_predictions = predict_months(past, first, last)
    return to_forecasts(pd.concat([past_predictions, load_model.predict(load_model.fit(past), coming)]))


def _ercot_outlook(ercot_week: pd.Series, ours: Outlook) -> Outlook:
    days = pd.date_range(ours.day, periods=len(ours.daily_peaks))
    peaks = daily_peak(day_by_hour(ercot_week)).reindex(days).to_numpy(dtype=np.float64)
    if np.isnan(peaks).any():
        raise ValueError("ERCOT's forecast does not cover the days ahead")
    return Outlook(ours.day, peaks, ours.month_high, ours.week_average)


def _local_time(day: pd.Timestamp, hour: int) -> pd.Timestamp:
    return (day + pd.Timedelta(hours=hour)).tz_localize(ZONE, ambiguous=True, nonexistent="shift_forward")
