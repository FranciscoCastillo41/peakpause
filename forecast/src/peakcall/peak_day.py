from dataclasses import dataclass

import numpy as np
import pandas as pd

from peakcall.load_model import FORECAST_DAYS, LEADS
from peakcall.tables import ONE_DAY, Floats

DRAWS = 4000
MAX_PAST_RUNS = 365
MIN_PAST_RUNS = 90
LIKELY = (10, 50, 90)


@dataclass(frozen=True)
class Outlook:
    """What is known the evening before `day`, in MW. `daily_peaks` starts with `day` itself."""

    day: pd.Timestamp
    daily_peaks: Floats
    month_high: float
    week_average: float


@dataclass(frozen=True)
class PastRuns:
    """One row per earlier forecast run, one column per day ahead, both as logs.

    `surprise` is the forecast over the week average known at the time. `error` is the outcome over
    the forecast. A run stays in one row because its errors tend to share a sign.
    """

    surprise: Floats
    error: Floats


def simulate_peak_chance(outlook: Outlook, runs: PastRuns, later_ratios: Floats) -> float:
    rng = np.random.default_rng(outlook.day.toordinal())
    peaks = _simulate_forecast_days(outlook, runs, rng)
    rival = np.full(DRAWS, outlook.month_high)
    if peaks.shape[1] > 1:
        rival = np.maximum(rival, peaks[:, 1:].max(axis=1))
    if days_left_including(outlook.day) > FORECAST_DAYS:
        rival = np.maximum(rival, outlook.week_average * rng.choice(later_ratios, DRAWS))
    return float(np.mean(peaks[:, 0] > rival))


def likely_ranges(outlook: Outlook, runs: PastRuns, later_ratios: Floats) -> tuple[Floats, Floats | None]:
    """The low, middle and high end of 80% of outcomes, for each forecast day and the highest day after."""
    # The same draws as the chance, so the two can't disagree.
    peaks = _simulate_forecast_days(outlook, runs, np.random.default_rng(outlook.day.toordinal()))
    ahead = np.percentile(peaks, LIKELY, axis=0).T
    later = np.percentile(outlook.week_average * later_ratios, LIKELY) if len(later_ratios) else None
    return ahead, later


def _simulate_forecast_days(outlook: Outlook, runs: PastRuns, rng: np.random.Generator) -> Floats:
    picked_runs = rng.integers(0, len(runs.error), DRAWS)
    columns: list[Floats] = []
    for i, forecast in enumerate(outlook.daily_peaks):
        tendency = _fit_tendency(runs.surprise[:, i], runs.error[:, i])
        noise = runs.error[:, i] - tendency(runs.surprise[:, i])
        surprise = np.log(forecast / outlook.week_average)
        columns.append(forecast * np.exp(tendency(surprise) + noise[picked_runs]))
    return np.column_stack(columns)


def _fit_tendency(surprise: Floats, error: Floats) -> np.poly1d:
    # Forecasts far above recent demand have tended to be too high. A straight line takes that out.
    return np.poly1d(np.polyfit(surprise, error, 1))


def collect_past_runs(forecast: pd.DataFrame, actual: pd.Series, day: pd.Timestamp) -> PastRuns:
    """Use only runs whose last day was over before `day`. `forecast` has one column per lead."""
    runs = pd.concat({lead: _surprise_and_error(forecast[lead], actual, lead) for lead in LEADS}, axis=1)
    finished = runs[: day - FORECAST_DAYS * ONE_DAY].dropna().tail(MAX_PAST_RUNS)
    if len(finished) < MIN_PAST_RUNS:
        raise ValueError(f"only {len(finished)} finished runs before {day:%Y-%m-%d}, need {MIN_PAST_RUNS}")
    surprise, error = (finished.xs(name, axis=1, level=1) for name in ("surprise", "error"))
    return PastRuns(surprise.to_numpy(np.float64), error.to_numpy(np.float64))


def _surprise_and_error(forecast: pd.Series, actual: pd.Series, lead: int) -> pd.DataFrame:
    started = pd.DatetimeIndex(forecast.index) - (lead - 1) * ONE_DAY
    average_then = actual.rolling(7).mean().reindex(started - ONE_DAY).to_numpy()
    outcome = actual.reindex(forecast.index).to_numpy()
    columns = {
        "surprise": np.log(forecast.to_numpy() / average_then),
        "error": np.log(outcome / forecast.to_numpy()),
    }
    return pd.DataFrame(columns, index=started)


def later_month_ratios(actual: pd.Series, day: pd.Timestamp) -> Floats:
    """How high the days beyond the forecast went in earlier years, relative to the week before."""
    beyond = days_left_including(day) - FORECAST_DAYS
    if beyond <= 0:
        return np.array([], dtype=np.float64)
    average = actual.rolling(7).mean()
    ratios: list[float] = []
    for start in _similar_dates(pd.Timestamp(actual.index[0]).year, day):
        rest = actual[start + FORECAST_DAYS * ONE_DAY : start + (FORECAST_DAYS + beyond - 1) * ONE_DAY]
        before = average.get(start - ONE_DAY, np.nan)
        if len(rest) == beyond and rest.notna().all() and not np.isnan(before):
            ratios.append(float(rest.max() / before))
    if not ratios:
        raise ValueError(f"no earlier year covers the rest of the month after {day:%Y-%m-%d}")
    return np.array(ratios)


def _similar_dates(first_year: int, day: pd.Timestamp) -> list[pd.Timestamp]:
    # Dates up to ten days either side count too, because there are only a few earlier years.
    same_dates = [day.replace(year=year, day=min(day.day, 28)) for year in range(first_year, day.year)]
    return [date + shift * ONE_DAY for date in same_dates for shift in range(-10, 11, 2)]


def days_left_including(day: pd.Timestamp) -> int:
    return day.days_in_month - day.day + 1
