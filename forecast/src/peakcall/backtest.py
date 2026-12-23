from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from peakcall import load_model, policy
from peakcall.correction import fit_shift
from peakcall.forecasts import Assessment, Forecasts, assess, predict_months, to_forecasts
from peakcall.load_model import Inputs
from peakcall.policy import Site
from peakcall.tables import daily_peak, values_on

FIRST_FORECAST_MONTH = pd.Period("2022-04", "M")
FIRST_REPLAY_MONTH = pd.Period("2022-08", "M")
PAUSE_COSTS = (40, 100, 250, 500)
RULE_SETTINGS = (0.92, 0.94, 0.96, 0.98, 1.0, 1.02, 1.04)
CHANCE_BINS = [0, 0.02, 0.05, 0.1, 0.2, 0.4, 1.0]


def walk_forward(inputs: Inputs, last_month: pd.Period) -> Forecasts:
    rows = load_model.build_rows(inputs)
    return to_forecasts(predict_months(rows, FIRST_FORECAST_MONTH, last_month))


def replay(forecasts: Forecasts, load: pd.DataFrame, first: pd.Period, last: pd.Period) -> pd.DataFrame:
    """One row per day. Months with missing data are left out, since their peak can't be judged fairly."""
    actual_peak = daily_peak(load)
    records = [
        _describe(assess(forecasts, actual_peak, day)) | _judge(load, day)
        for month in pd.period_range(first, last, freq="M")
        if _is_complete(forecasts, actual_peak, month)
        for day in _days_of(month)
    ]
    days = pd.DataFrame(records).set_index("day")
    in_window = [
        policy.window_covers(start, policy.WINDOW_HOURS, hour)
        for start, hour in zip(days["window_start"], days["highest_hour"], strict=True)
    ]
    days["in_window"] = days["is_peak"] & np.array(in_window)
    return days


def _is_complete(forecasts: Forecasts, actual_peak: pd.Series, month: pd.Period) -> bool:
    days = _days_of(month)
    forecast_there = forecasts.daily_peak_by_lead.reindex(days).notna().all(axis=None)
    return bool(forecast_there and actual_peak.reindex(days).notna().all())


def _days_of(month: pd.Period) -> pd.DatetimeIndex:
    return pd.date_range(month.start_time, periods=month.days_in_month)


def _describe(found: Assessment) -> dict[str, Any]:
    return {
        "day": found.outlook.day,
        "chance": found.chance,
        "forecast_peak": float(found.outlook.daily_peaks[0]),
        "month_high": found.outlook.month_high,
        "window_start": found.window_start,
    }


def _judge(load: pd.DataFrame, day: pd.Timestamp) -> dict[str, Any]:
    whole_month = daily_peak(load.loc[day.replace(day=1) : day + pd.offsets.MonthEnd(0)])
    return {
        "is_peak": bool(whole_month.idxmax() == day),
        "actual_peak": float(whole_month[day]),
        "highest_hour": int(np.argmax(values_on(load, day))),
    }


def write_days(days: pd.DataFrame, path: Path) -> None:
    whole = ["forecast_peak", "month_high", "actual_peak"]
    flags = ["is_peak", "in_window"]
    table = days.round({"chance": 6}).astype(dict.fromkeys(whole + flags, int))
    path.parent.mkdir(parents=True, exist_ok=True)
    table.to_csv(path)


def chance_shift(raw: pd.DataFrame) -> float:
    return round(fit_shift(raw["chance"].to_numpy(np.float64), int(raw["is_peak"].sum())), 3)


def summarise(days: pd.DataFrame, peak_value_per_mw: float) -> dict[str, Any]:
    scored = pd.DatetimeIndex(days.index).to_period("M").unique()
    skipped = pd.period_range(scored[0], scored[-1], freq="M").difference(scored)
    policies = [
        result
        for cost in PAUSE_COSTS
        for result in _compare_methods(days, Site(peak_value_per_mw, cost), years=len(scored) / 12)
    ]
    return {
        "months": len(scored),
        "skipped_months": [str(month) for month in skipped],
        "first_day": f"{days.index[0]:%Y-%m-%d}",
        "last_day": f"{days.index[-1]:%Y-%m-%d}",
        "peak_value_per_mw": peak_value_per_mw,
        "day_ahead_peak_error": round(
            float((days["forecast_peak"] / days["actual_peak"] - 1).abs().mean()), 4
        ),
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
