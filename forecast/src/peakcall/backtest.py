from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd

from peakcall import load_model, peak_day, policy
from peakcall.load_model import Inputs
from peakcall.peak_day import Outlook
from peakcall.policy import Site
from peakcall.tables import ONE_DAY, values_on

FIRST_FORECAST_MONTH = pd.Period("2022-04", "M")
PAUSE_COSTS = (40, 100, 250, 500)
RULE_SETTINGS = (0.92, 0.94, 0.96, 0.98, 1.0, 1.02, 1.04)
CHANCE_BINS = [0, 0.02, 0.05, 0.1, 0.2, 0.4, 1.0]


@dataclass(frozen=True)
class Forecasts:
    hourly: pd.DataFrame
    """Made the evening before: one row per target day, one column per hour."""
    daily_peak: pd.DataFrame
    """One row per target day, one column per lead."""


def walk_forward(inputs: Inputs, last_month: pd.Period) -> Forecasts:
    rows = load_model.build_rows(inputs)
    return to_forecasts(predict_months(rows, FIRST_FORECAST_MONTH, last_month))


def predict_months(rows: pd.DataFrame, first: pd.Period, last: pd.Period) -> pd.DataFrame:
    """Each month is predicted by a model trained only on the months before it."""
    day = pd.DatetimeIndex(rows.index.get_level_values(0))
    predictions: list[pd.DataFrame] = []
    for month in pd.period_range(first, last, freq="M"):
        target = rows[(day >= month.start_time) & (day <= month.end_time)]
        if not target.empty:
            model = load_model.fit(rows[day < month.start_time])
            predictions.append(load_model.predict(model, target))
    return pd.concat(predictions)


def to_forecasts(predictions: pd.DataFrame) -> Forecasts:
    evening_before = predictions[predictions["lead"] == 1]
    return Forecasts(
        hourly=evening_before.pivot_table(index="day", columns="hour", values="load"),
        daily_peak=predictions.pivot_table(index="day", columns="lead", values="load", aggfunc="max"),
    )


def build_outlook(forecasts: Forecasts, actual_peak: pd.Series, day: pd.Timestamp) -> Outlook:
    yesterday = day - ONE_DAY
    month_so_far = actual_peak[day.replace(day=1) : yesterday]
    week = actual_peak[day - 7 * ONE_DAY : yesterday]
    ahead = min(peak_day.FORECAST_DAYS, peak_day.days_left(day))
    peaks = np.array([float(forecasts.daily_peak[i + 1].loc[day + i * ONE_DAY]) for i in range(ahead)])
    if np.isnan(peaks).any() or month_so_far.isna().any() or week.isna().any():
        raise ValueError(f"missing demand or forecast around {day:%Y-%m-%d}")
    month_high = float(month_so_far.max()) if len(month_so_far) else 0.0
    return Outlook(day, peaks, month_high, float(week.mean()))


def replay(forecasts: Forecasts, load: pd.DataFrame, first: pd.Period, last: pd.Period) -> pd.DataFrame:
    """One row per day. A month with a missing day is left out, since its peak can't be judged fairly."""
    actual_peak = load.max(axis=1)
    records: list[dict[str, Any]] = []
    for month in pd.period_range(first, last, freq="M"):
        days = pd.date_range(month.start_time, periods=month.days_in_month)
        try:
            records += [_replay_day(forecasts, load, actual_peak, day) for day in days]
        except (KeyError, ValueError):
            continue
    return pd.DataFrame(records).set_index("day")


def _replay_day(
    forecasts: Forecasts, load: pd.DataFrame, actual_peak: pd.Series, day: pd.Timestamp
) -> dict[str, Any]:
    known = actual_peak[: day - ONE_DAY]
    outlook = build_outlook(forecasts, known, day)
    runs = peak_day.collect_past_runs(forecasts.daily_peak[: day - ONE_DAY], known, day)
    start = policy.window_start(values_on(forecasts.hourly, day))
    decided = {
        "day": day,
        "chance": peak_day.peak_chance(outlook, runs, peak_day.later_month_ratios(known, day)),
        "forecast_peak": float(outlook.daily_peaks[0]),
        "month_high": outlook.month_high,
        "window_start": start,
    }
    whole_month = actual_peak[day.replace(day=1) : day + pd.offsets.MonthEnd(0)]
    is_peak = bool(whole_month.idxmax() == day)
    hour = int(np.argmax(values_on(load, day)))
    outcome = {
        "is_peak": is_peak,
        "in_window": is_peak and start <= hour < start + policy.WINDOW_HOURS,
        "forecast_error": float(outlook.daily_peaks[0] / actual_peak[day] - 1),
    }
    return decided | outcome


def summarise(days: pd.DataFrame, peak_value_per_mw: float) -> dict[str, Any]:
    months = int(pd.DatetimeIndex(days.index).to_period("M").nunique())
    policies = [
        result
        for cost in PAUSE_COSTS
        for result in _compare_methods(days, Site(peak_value_per_mw, cost), years=months / 12)
    ]
    return {
        "months": months,
        "first_day": f"{days.index[0]:%Y-%m-%d}",
        "last_day": f"{days.index[-1]:%Y-%m-%d}",
        "peak_value_per_mw": peak_value_per_mw,
        "day_ahead_peak_error": round(float(days["forecast_error"].abs().mean()), 4),
        "window_hit_rate_on_peak_days": round(float(days["in_window"].sum() / days["is_peak"].sum()), 3),
        "brier": round(float(((days["chance"] - days["is_peak"]) ** 2).mean()), 4),
        "peaks_expected": round(float(days["chance"].sum()), 1),
        "calibration": _calibrate(days),
        "policies": policies,
    }


def _compare_methods(days: pd.DataFrame, site: Site, years: float) -> list[dict[str, Any]]:
    ours = pd.Series([policy.should_pause(float(c), site) for c in days["chance"]], index=days.index)
    # The rule gets its best setting for each cost, picked with hindsight, so the comparison favours it.
    rules = {setting: days["forecast_peak"] >= setting * days["month_high"] for setting in RULE_SETTINGS}
    best = max(rules, key=lambda setting: _net_dollars(days, rules[setting], site))
    return [
        {
            "pause_cost_per_mwh": site.pause_cost_per_mwh,
            "method": method,
            "peaks_caught": int((days["in_window"] & pauses).sum()),
            "hours_paused_per_year": round(float(pauses.sum() * policy.WINDOW_HOURS / years)),
            "net_dollars_per_mw_year": round(_net_dollars(days, pauses, site) / years),
        }
        for method, pauses in (("forecast", ours), (f"simple rule at {best:.0%}", rules[best]))
    ]


def _net_dollars(days: pd.DataFrame, pauses: pd.Series, site: Site) -> float:
    saved = site.peak_value_per_mw * (days["in_window"] & pauses).sum()
    return float(saved - site.pause_cost_per_mw * pauses.sum())


def _calibrate(days: pd.DataFrame) -> list[dict[str, Any]]:
    bins = pd.cut(days["chance"], CHANCE_BINS, include_lowest=True)
    return [
        {
            "days": len(group),
            "said": round(float(group["chance"].mean()), 3),
            "was": round(float(group["is_peak"].mean()), 3),
        }
        for _, group in days.groupby(bins, observed=True)
    ]
