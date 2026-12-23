from dataclasses import dataclass

import numpy as np
import pandas as pd

from peakcall import load_model, peak_day, policy
from peakcall.load_model import FORECAST_DAYS
from peakcall.peak_day import Outlook, PastRuns
from peakcall.tables import ONE_DAY, Floats, values_on


@dataclass(frozen=True)
class Forecasts:
    hourly_evening_before: pd.DataFrame
    daily_peak_by_lead: pd.DataFrame


@dataclass(frozen=True)
class Assessment:
    outlook: Outlook
    past_runs: PastRuns
    later_ratios: Floats
    chance: float
    window_start: int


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
        hourly_evening_before=evening_before.pivot_table(index="day", columns="hour", values="load"),
        daily_peak_by_lead=predictions.pivot_table(index="day", columns="lead", values="load", aggfunc="max"),
    )


def assess(forecasts: Forecasts, actual_peak: pd.Series, day: pd.Timestamp) -> Assessment:
    """The one path from forecasts to a decision, for live and replayed calls alike."""
    yesterday = day - ONE_DAY
    # Cut everything here, so that nothing below can see the day itself or later.
    known_peak = actual_peak[:yesterday]
    known_forecasts = forecasts.daily_peak_by_lead[:yesterday]
    outlook = build_outlook(forecasts, known_peak, day)
    past_runs = peak_day.collect_past_runs(known_forecasts, known_peak, day)
    later_ratios = peak_day.later_month_ratios(known_peak, day)
    return Assessment(
        outlook=outlook,
        past_runs=past_runs,
        later_ratios=later_ratios,
        chance=peak_day.simulate_peak_chance(outlook, past_runs, later_ratios),
        window_start=policy.window_start(values_on(forecasts.hourly_evening_before, day)),
    )


def build_outlook(forecasts: Forecasts, known_peak: pd.Series, day: pd.Timestamp) -> Outlook:
    yesterday = day - ONE_DAY
    month_so_far = known_peak[day.replace(day=1) : yesterday]
    week = known_peak[day - 7 * ONE_DAY : yesterday]
    ahead = min(FORECAST_DAYS, peak_day.days_left_including(day))
    by_lead = forecasts.daily_peak_by_lead
    peaks = np.array([float(by_lead[i + 1].get(day + i * ONE_DAY, np.nan)) for i in range(ahead)])
    if np.isnan(peaks).any() or month_so_far.isna().any() or week.isna().any():
        raise ValueError(f"missing demand or forecast around {day:%Y-%m-%d}")
    month_high = float(month_so_far.max()) if len(month_so_far) else 0.0
    return Outlook(day, peaks, month_high, float(week.mean()))
