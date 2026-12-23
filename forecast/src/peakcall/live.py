from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd

from peakcall import backtest, load_model, peak_day, policy, store
from peakcall.backtest import Forecasts
from peakcall.load_model import Inputs
from peakcall.peak_day import Outlook
from peakcall.policy import Site
from peakcall.store import Demand
from peakcall.tables import ONE_DAY, ZONE, day_by_hour, values_on

# The backtest assumes the day before is known in full, so calls wait until most of it has happened.
EARLIEST_HOUR = 18
# One more than the hours left at 18:00, because the feed runs an hour behind.
MAX_ESTIMATED_HOURS = 24 - EARLIEST_HOUR + 1
# Enough months for a full year of finished forecast runs.
HISTORY = pd.DateOffset(months=14)

REFERENCE_COSTS_PER_MWH = {"cheap": 40, "middle": 100, "costly": 250}


@dataclass(frozen=True)
class Assessment:
    ours: Outlook
    ercot: Outlook
    chance: float
    ercot_chance: float
    window_start: int
    estimated_hours: int


def call_tomorrow(
    demand: Demand, temperature: pd.DataFrame, now: pd.Timestamp, peak_value_per_mw: float
) -> dict[str, Any]:
    local = now.tz_convert(ZONE)
    if local.hour < EARLIEST_HOUR:
        raise ValueError(f"too early, wait until {EARLIEST_HOUR}:00 Central")
    today = local.tz_localize(None).normalize()
    return _record(_assess(demand, temperature, today), local, peak_value_per_mw)


def _assess(demand: Demand, temperature: pd.DataFrame, today: pd.Timestamp) -> Assessment:
    day = today + ONE_DAY
    load, estimated_hours = fill_rest_of_today(demand, today)
    inputs = use_newest_weather(store.build_inputs(load, temperature), day)
    forecasts = _forecast(inputs, day)
    actual_peak = inputs.load.max(axis=1)[:today]
    ours = backtest.build_outlook(forecasts, actual_peak, day)
    ercot = _ercot_outlook(demand.ercot_week, ours)
    # ERCOT's old forecasts are not archived, so the size of our own errors stands in for theirs.
    runs = peak_day.collect_past_runs(forecasts.daily_peak[:today], actual_peak, day)
    later = peak_day.later_month_ratios(actual_peak, day)
    return Assessment(
        ours=ours,
        ercot=ercot,
        chance=peak_day.peak_chance(ours, runs, later),
        ercot_chance=peak_day.peak_chance(ercot, runs, later),
        window_start=policy.window_start(values_on(forecasts.hourly, day)),
        estimated_hours=estimated_hours,
    )


def _record(found: Assessment, made_at: pd.Timestamp, peak_value_per_mw: float) -> dict[str, Any]:
    return {
        "day": f"{found.ours.day:%Y-%m-%d}",
        "made_at": made_at.isoformat(timespec="seconds"),
        "window_opens": _local_time(found.ours.day, found.window_start).isoformat(),
        "window_start": found.window_start,
        "window_hours": policy.WINDOW_HOURS,
        "chance": round(found.chance, 4),
        "ercot_chance": round(found.ercot_chance, 4),
        "forecast_peak_mw": round(float(found.ours.daily_peaks[0])),
        "ercot_forecast_peak_mw": round(float(found.ercot.daily_peaks[0])),
        "month_high_mw": round(found.ours.month_high),
        "hours_of_today_estimated": found.estimated_hours,
        "peak_value_per_mw": peak_value_per_mw,
        "sites": {
            name: _call_site(found, Site(peak_value_per_mw, cost))
            for name, cost in REFERENCE_COSTS_PER_MWH.items()
        },
    }


def _call_site(found: Assessment, site: Site) -> dict[str, Any]:
    return {
        "pause_cost_per_mwh": site.pause_cost_per_mwh,
        "expected_net_per_mw": round(policy.expected_net_per_mw(found.chance, site), 2),
        "pause": {
            "forecast": policy.should_pause(found.chance, site),
            "ercot_forecast": policy.should_pause(found.ercot_chance, site),
            "simple_rule": policy.simple_rule_pauses(float(found.ours.daily_peaks[0]), found.ours.month_high),
        },
    }


def fill_rest_of_today(demand: Demand, today: pd.Timestamp) -> tuple[pd.Series, int]:
    """Use ERCOT's own forecast for the hours of today that have not been measured yet."""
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


def use_newest_weather(inputs: Inputs, day: pd.Timestamp) -> Inputs:
    """The archive has no forecast "from k days before" a future day. The newest one is that forecast."""
    newest = inputs.temps[0]
    temps = {0: newest[: day - ONE_DAY]}
    for lead in load_model.LEADS:
        target = day + (lead - 1) * ONE_DAY
        if target not in newest.index or np.isnan(values_on(newest, target)).any():
            raise ValueError(f"no weather forecast for {target:%Y-%m-%d}")
        temps[lead] = inputs.temps[lead].copy()
        temps[lead].loc[target] = newest.loc[target]
        temps[lead] = temps[lead][:target]
    return Inputs(inputs.load, temps)


def _forecast(inputs: Inputs, day: pd.Timestamp) -> Forecasts:
    rows = load_model.build_rows(inputs)
    dates = pd.DatetimeIndex(rows.index.get_level_values(0))
    past, coming = rows[dates < day], rows[dates >= day]
    first, last = (day - HISTORY).to_period("M"), (day - ONE_DAY).to_period("M")
    past_predictions = backtest.predict_months(past, first, last)
    return backtest.to_forecasts(
        pd.concat([past_predictions, load_model.predict(load_model.fit(past), coming)])
    )


def _ercot_outlook(ercot_week: pd.Series, ours: Outlook) -> Outlook:
    days = pd.date_range(ours.day, periods=len(ours.daily_peaks))
    peaks = day_by_hour(ercot_week).max(axis=1).reindex(days).to_numpy(dtype=np.float64)
    if np.isnan(peaks).any():
        raise ValueError("ERCOT's forecast does not cover the days ahead")
    return Outlook(ours.day, peaks, ours.month_high, ours.week_average)


def _local_time(day: pd.Timestamp, hour: int) -> pd.Timestamp:
    return (day + pd.Timedelta(hours=hour)).tz_localize(ZONE, ambiguous=True, nonexistent="shift_forward")
