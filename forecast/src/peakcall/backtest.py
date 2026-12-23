"""Replay past months, using only what was known the evening before each day."""

from dataclasses import dataclass

import numpy as np
import pandas as pd

from peakcall import load_model, peak_day, policy
from peakcall.load_model import Inputs
from peakcall.tables import values_on

FIRST_TRAINED_MONTH = "2022-04"
PAUSE_COSTS = (40, 100, 250, 500)


@dataclass(frozen=True)
class Forecasts:
    """Forecasts as they would have been made at the time."""

    hourly: pd.DataFrame
    """Day-ahead demand, one row per target day and one column per hour."""
    daily_peak: pd.DataFrame
    """Highest forecast hour, one row per target day and one column per lead."""


def walk_forward(inputs: Inputs, last_day: pd.Timestamp) -> Forecasts:
    """Forecast every month with a model trained only on the months before it."""
    rows = load_model.all_features(inputs)
    first = pd.Period(FIRST_TRAINED_MONTH, "M")
    return as_forecasts(predict_months(rows, first, last_day.to_period("M")))


def predict_months(rows: pd.DataFrame, first: pd.Period, last: pd.Period) -> pd.DataFrame:
    """Predictions for each month from a model that has not seen that month or any later one."""
    day = pd.DatetimeIndex(rows.index.get_level_values(0))
    predictions: list[pd.DataFrame] = []
    for month in pd.period_range(first, last, freq="M"):
        ahead = rows[(day >= month.start_time) & (day <= month.end_time)]
        if not ahead.empty:
            predictions.append(load_model.predict(load_model.fit(rows[day < month.start_time]), ahead))
    return pd.concat(predictions)


def as_forecasts(predictions: pd.DataFrame) -> Forecasts:
    """Reshape model output into the two tables the call needs."""
    day_ahead = predictions[predictions["lead"] == 1]
    return Forecasts(
        hourly=day_ahead.pivot_table(index="day", columns="hour", values="load"),
        daily_peak=predictions.pivot_table(index="day", columns="lead", values="load", aggfunc="max"),
    )


def outlook(forecasts: Forecasts, actual_peak: pd.Series, day: pd.Timestamp) -> peak_day.Outlook:
    """What was known the evening before `day`. Raises KeyError or ValueError if anything is missing."""
    ahead = min(peak_day.FORECAST_DAYS, peak_day.days_left(day))
    peaks = [float(forecasts.daily_peak[i + 1].loc[day + pd.Timedelta(days=i)]) for i in range(ahead)]
    yesterday = day - pd.Timedelta(days=1)
    month = actual_peak[day.replace(day=1) : yesterday]
    week = actual_peak[day - pd.Timedelta(days=7) : yesterday]
    if np.isnan(peaks).any() or month.isna().any() or week.isna().any():
        raise ValueError(f"missing demand or forecast around {day:%Y-%m-%d}")
    high = float(month.max()) if len(month) else 0.0
    return peak_day.Outlook(day, np.array(peaks), high, float(week.mean()))


def replay(forecasts: Forecasts, load: pd.DataFrame, first_month: str, last_month: str) -> pd.DataFrame:
    """One row per day: the chance, the window, and what happened. Months with a missing day are left out."""
    peak = load.max(axis=1)
    records: list[dict[str, object]] = []
    for month in pd.period_range(first_month, last_month, freq="M"):
        days = pd.date_range(month.start_time, periods=month.days_in_month)
        try:
            rows = [_replay_day(forecasts, load, peak, day) for day in days]
        except (KeyError, ValueError):
            continue
        records.extend(rows)
    return pd.DataFrame(records).set_index("day")


def _replay_day(
    forecasts: Forecasts, load: pd.DataFrame, peak: pd.Series, day: pd.Timestamp
) -> dict[str, object]:
    known = outlook(forecasts, peak, day)
    # Everything after yesterday is cut off here, so a mistake further down cannot look ahead.
    past = peak[: day - pd.Timedelta(days=1)]
    runs = peak_day.past_runs(forecasts.daily_peak[: day - pd.Timedelta(days=1)], past, day)
    chance = peak_day.peak_chance(known, runs, peak_day.later_month_ratios(past, day), seed=day.toordinal())
    month = peak[day.replace(day=1) : day + pd.offsets.MonthEnd(0)]
    start = policy.window_start(values_on(forecasts.hourly, day))
    is_peak = bool(month.idxmax() == day)
    hour = int(np.argmax(values_on(load, day)))
    return {
        "day": day,
        "chance": chance,
        "rule": policy.simple_rule(float(known.daily_peaks[0]), known.month_high),
        "window_start": start,
        "is_peak": is_peak,
        "in_window": is_peak and start <= hour < start + policy.WINDOW_HOURS,
        "forecast_error": float(known.daily_peaks[0] / peak[day] - 1),
    }


def summary(days: pd.DataFrame, peak_value_per_mw: float) -> dict[str, object]:
    """The numbers worth quoting, as plain JSON types."""
    months = int(pd.DatetimeIndex(days.index).to_period("M").nunique())
    years = months / 12
    hours = policy.WINDOW_HOURS
    table: list[dict[str, object]] = []
    for cost in PAUSE_COSTS:
        site = policy.Site(peak_value_per_mw, cost)
        ours = pd.Series([policy.decide(float(c), site).pause for c in days["chance"]], index=days.index)
        for name, pause in (("forecast", ours), ("simple rule", days["rule"])):
            net = peak_value_per_mw * (days["in_window"] & pause).sum() - cost * hours * pause.sum()
            table.append(
                {
                    "pause_cost_per_mwh": cost,
                    "method": name,
                    "peaks_caught": int((days["in_window"] & pause).sum()),
                    "hours_paused_per_year": round(float(pause.sum() * hours / years)),
                    "net_dollars_per_mw_year": round(float(net / years)),
                }
            )
    bins = pd.cut(days["chance"], [0, 0.02, 0.05, 0.1, 0.2, 0.4, 1.0], include_lowest=True)
    groups = days.groupby(bins, observed=True)
    calibration = [
        {
            "days": len(g),
            "said": round(float(g["chance"].mean()), 3),
            "was": round(float(g["is_peak"].mean()), 3),
        }
        for _, g in groups
    ]
    outcome = days["is_peak"].astype(float)
    return {
        "months": months,
        "first_day": f"{days.index[0]:%Y-%m-%d}",
        "last_day": f"{days.index[-1]:%Y-%m-%d}",
        "peak_value_per_mw": peak_value_per_mw,
        "day_ahead_peak_error": round(float(days["forecast_error"].abs().mean()), 4),
        "window_hit_rate_on_peak_days": round(float(days["in_window"].sum() / days["is_peak"].sum()), 3),
        "brier": round(float(((days["chance"] - outcome) ** 2).mean()), 4),
        "peaks_expected": round(float(days["chance"].sum()), 1),
        "calibration": calibration,
        "policies": table,
    }
