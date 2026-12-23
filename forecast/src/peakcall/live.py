"""Tomorrow's call, from the data that is public this evening."""

from typing import Any

import pandas as pd

from peakcall import backtest, load_model, peak_day, policy, store
from peakcall.load_model import Inputs
from peakcall.tables import ZONE, by_day, fill_skipped_hour, values_on

EARLIEST_HOUR = 18
"""Calls wait until most of today's demand is known, as the backtest assumes."""

MAX_FILLED_HOURS = 24 - EARLIEST_HOUR + 1
HISTORY_MONTHS = 14
"""Enough finished forecasts for a year of errors."""

SITES = {"cheap": 40, "middle": 100, "costly": 250}
"""Reference sites, by the dollars per MWh that pausing costs them."""


def tomorrow(
    demand: store.Demand, temperature: pd.DataFrame, now: pd.Timestamp, peak_value_per_mw: float
) -> dict[str, Any]:
    """Make the call for the day after `now`."""
    local = now.tz_convert(ZONE)
    if local.hour < EARLIEST_HOUR:
        raise ValueError(
            f"too early: wait until {EARLIEST_HOUR}:00 Central, when today's demand is mostly known"
        )
    today = local.tz_localize(None).normalize()
    day = today + pd.Timedelta(days=1)
    known, filled = _finish_today(demand, today)
    inputs = _with_live_weather(store.inputs(known, temperature), day)

    forecasts = _forecasts(inputs, day)
    actual_peak = inputs.load.max(axis=1)[:today]
    runs = peak_day.past_runs(forecasts.daily_peak[:today], actual_peak, day)
    later = peak_day.later_month_ratios(actual_peak, day)
    ours = backtest.outlook(forecasts, actual_peak, day)
    chance = peak_day.peak_chance(ours, runs, later, seed=day.toordinal())

    week = fill_skipped_hour(by_day(demand.ercot_week)).max(axis=1)
    ahead = len(ours.daily_peaks)
    ercot_peaks = week.reindex(pd.date_range(day, periods=ahead)).to_numpy(dtype=float)
    if pd.isna(ercot_peaks).any():
        raise ValueError("ERCOT's forecast does not cover the days ahead")
    ercot = peak_day.Outlook(day, ercot_peaks, ours.month_high, ours.week_average)
    # ERCOT's past forecasts are not archived, so ours stand in for how wrong it tends to be.
    ercot_chance = peak_day.peak_chance(ercot, runs, later, seed=day.toordinal())

    start = policy.window_start(values_on(forecasts.hourly, day))
    opens = (day + pd.Timedelta(hours=start)).tz_localize(ZONE, ambiguous=True, nonexistent="shift_forward")
    rule = policy.simple_rule(float(ours.daily_peaks[0]), ours.month_high)
    return {
        "day": f"{day:%Y-%m-%d}",
        "made_at": local.isoformat(timespec="seconds"),
        "window_opens": opens.isoformat(),
        "window_start": start,
        "window_hours": policy.WINDOW_HOURS,
        "chance": round(chance, 4),
        "ercot_chance": round(ercot_chance, 4),
        "forecast_peak_mw": round(float(ours.daily_peaks[0])),
        "ercot_forecast_peak_mw": round(float(ercot_peaks[0])),
        "month_high_mw": round(ours.month_high),
        "hours_of_today_estimated": filled,
        "peak_value_per_mw": peak_value_per_mw,
        "sites": {
            name: _site(cost, peak_value_per_mw, chance, ercot_chance, rule) for name, cost in SITES.items()
        },
    }


def _site(cost: float, value: float, chance: float, ercot_chance: float, rule: bool) -> dict[str, Any]:
    site = policy.Site(value, cost)
    ours = policy.decide(chance, site)
    return {
        "pause_cost_per_mwh": cost,
        "expected_net_per_mw": ours.expected_net_per_mw,
        "pause": {
            "forecast": ours.pause,
            "ercot_forecast": policy.decide(ercot_chance, site).pause,
            "simple_rule": rule,
        },
    }


def _finish_today(demand: store.Demand, today: pd.Timestamp) -> tuple[pd.Series, int]:
    """Fill the hours of today that have not happened yet with ERCOT's own forecast for them."""
    start = today.tz_localize(ZONE).tz_convert("UTC")
    end = (today + pd.Timedelta(days=1)).tz_localize(ZONE).tz_convert("UTC")
    hours = pd.date_range(start, end, freq="h", inclusive="left")
    missing = hours.difference(pd.DatetimeIndex(demand.actual.dropna().index))
    if len(missing) > MAX_FILLED_HOURS:
        raise ValueError(f"{len(missing)} hours of today's demand are missing, the feed looks stale")
    estimate = demand.ercot_today.reindex(missing)
    if estimate.isna().any():
        raise ValueError("ERCOT's forecast does not cover the rest of today")
    known = pd.concat([demand.actual[demand.actual.index < end].drop(missing, errors="ignore"), estimate])
    return known.sort_index(), len(missing)


def _with_live_weather(inputs: Inputs, day: pd.Timestamp) -> Inputs:
    """For days still to come, the newest forecast is the k-days-ahead forecast."""
    temps = dict(inputs.temps)
    for lead in load_model.LEADS:
        table = temps[lead].copy()
        target = day + pd.Timedelta(days=lead - 1)
        if target not in inputs.temps[0].index:
            raise ValueError(f"no weather forecast for {target:%Y-%m-%d}")
        table.loc[target] = inputs.temps[0].loc[target]
        temps[lead] = table[:target]
    temps[0] = inputs.temps[0][: day - pd.Timedelta(days=1)]
    return Inputs(inputs.load, temps)


def _forecasts(inputs: Inputs, day: pd.Timestamp) -> backtest.Forecasts:
    """Past forecasts for the error record, and the coming week from everything known now."""
    rows = load_model.all_features(inputs)
    dates = pd.DatetimeIndex(rows.index.get_level_values(0))
    first = (day - pd.DateOffset(months=HISTORY_MONTHS)).to_period("M")
    past = backtest.predict_months(rows[dates < day], first, (day - pd.Timedelta(days=1)).to_period("M"))
    coming = load_model.predict(load_model.fit(rows[dates < day]), rows[dates >= day])
    return backtest.as_forecasts(pd.concat([past, coming]))
