from dataclasses import dataclass, replace
from typing import Any

import numpy as np
import pandas as pd

from peakcall import load_model, policy, store
from peakcall.correction import shift_chance
from peakcall.forecasts import Assessment, Forecasts, assess, predict_months, to_forecasts
from peakcall.load_model import Inputs
from peakcall.peak_day import LIKELY, Outlook, likely_ranges, simulate_peak_chance
from peakcall.policy import SimpleRule, Site
from peakcall.store import Demand
from peakcall.tables import ONE_DAY, ZONE, Floats, daily_peak, day_by_hour, values_on

# The backtest assumes the day before is known in full, so calls wait until most of it has happened.
EARLIEST_HOUR = 18
# One more than the hours left at 18:00, because the feed runs an hour behind.
MAX_ESTIMATED_HOURS = 24 - EARLIEST_HOUR + 1
# Enough months for a full year of finished forecast runs.
HISTORY = pd.DateOffset(months=14)
RECENT_DAYS = 90
MAX_RECENT_DAYS_MISSING = 10


@dataclass(frozen=True)
class ReferenceSite:
    pause_cost_per_mwh: float
    rule: SimpleRule
    ercot_rule: SimpleRule


# Each rule was the best one for its cost in the backtest, so the live opponents are tough ones.
REFERENCE_SITES = {
    "cheap": ReferenceSite(40, rule=SimpleRule(0.95, 1), ercot_rule=SimpleRule(0.97, 1)),
    "middle": ReferenceSite(100, rule=SimpleRule(0.98, 1), ercot_rule=SimpleRule(1.0, 1)),
    "costly": ReferenceSite(250, rule=SimpleRule(1.01, 4), ercot_rule=SimpleRule(1.03, 3)),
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
    _require_ercot_forecasts(inputs.ercot.dropna().index, tomorrow)
    ercot_day_ahead = values_on(inputs.ercot, tomorrow)
    forecasts = _forecast(inputs, tomorrow)
    raw = assess(forecasts, daily_peak(inputs.load), tomorrow)
    ours = replace(raw, chance=_correct(raw.chance))
    ercot = _ercot_outlook(demand.ercot_week, ours.outlook)
    # ERCOT's forecasts for later days are not archived, so the size of our own errors stands in for theirs.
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
        "hourly_forecast_mw": _whole(values_on(forecasts.hourly_evening_before, tomorrow)),
        **_describe_ranges(ours),
        **_describe_month_so_far(values_by_day=inputs.load, today=today),
        "hours_of_today_estimated": estimated_hours,
        "peak_value_per_mw": peak_value_per_mw,
        "sites": {
            name: _call_site(reference, peak_value_per_mw, ours, ercot_chance, float(ercot_day_ahead.max()))
            for name, reference in REFERENCE_SITES.items()
        },
    }


def _describe_ranges(ours: Assessment) -> dict[str, Any]:
    ahead, later = likely_ranges(ours.outlook, ours.past_runs, ours.later_ratios)
    return {
        "range_percent": LIKELY[-1] - LIKELY[0],
        "ahead_mw": [_whole(day_range) for day_range in ahead],
        "later_mw": None if later is None else _whole(later),
    }


def _describe_month_so_far(values_by_day: pd.DataFrame, today: pd.Timestamp) -> dict[str, Any]:
    # Today's month, not tomorrow's, so the entry on a month's last evening holds the whole month.
    so_far = values_by_day.loc[today.replace(day=1) : today]
    measured = so_far.dropna()
    peaks, hours = daily_peak(measured), measured.idxmax(axis=1)
    # Only the page needs these, so a day without measurements is logged as null instead of stopping the call.
    return {
        "peaks_so_far_mw": [round(float(peaks[day])) if day in peaks else None for day in so_far.index],
        "highest_hours_so_far": [int(hours[day]) if day in hours else None for day in so_far.index],
        "hourly_so_far_mw": [
            _whole(values_on(measured, day)) if day in peaks else None for day in so_far.index
        ],
        "last_month_end_hourly_mw": _measured_month_end(values_by_day, today),
    }


def _measured_month_end(values_by_day: pd.DataFrame, today: pd.Timestamp) -> list[int] | None:
    # The entry made that evening had to estimate its last hours, and no other entry covers the day.
    month_end = today.replace(day=1) - ONE_DAY
    hours = values_on(values_by_day.reindex([month_end]), month_end)
    return None if np.isnan(hours).any() else _whole(hours)


def _whole(megawatts: Floats) -> list[int]:
    return [round(float(value)) for value in megawatts]


def _require_ercot_forecasts(days: pd.Index, tomorrow: pd.Timestamp) -> None:
    # The model accepts missing values here, so without this check it would quietly make a weaker call.
    if tomorrow not in days:
        raise ValueError(f"ERCOT's afternoon forecast for {tomorrow:%Y-%m-%d} is missing")
    recent = pd.date_range(end=tomorrow, periods=RECENT_DAYS)
    missing = int((~recent.isin(days)).sum())
    if missing > MAX_RECENT_DAYS_MISSING:
        raise ValueError(f"ERCOT's forecast is missing for {missing} of the last {RECENT_DAYS} days")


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
    day = ours.outlook.day.day
    return {
        "pause_cost_per_mwh": reference.pause_cost_per_mwh,
        "simple_rule": str(reference.rule),
        "ercot_rule": str(reference.ercot_rule),
        "expected_net_per_mw": round(policy.expected_net_per_mw(ours.chance, site), 2),
        "pause": {
            "forecast": policy.should_pause(ours.chance, site),
            "ercot_forecast": policy.should_pause(ercot_chance, site),
            "simple_rule": reference.rule.pauses(day, forecast_peak, month_high),
            "ercot_rule": reference.ercot_rule.pauses(day, ercot_peak, month_high),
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
