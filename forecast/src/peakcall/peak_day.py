from dataclasses import dataclass

import numpy as np
import pandas as pd

from peakcall.tables import ONE_DAY, Floats

DRAWS = 4000
FORECAST_DAYS = 7
MAX_PAST_RUNS = 365
MIN_PAST_RUNS = 90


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
    the forecast. A run stays in one row because its seven errors tend to share a sign.
    """

    surprise: Floats
    error: Floats


def peak_chance(outlook: Outlook, runs: PastRuns, later_ratios: Floats) -> float:
    """Simulate the rest of the month many times and count how often `outlook.day` ends up highest."""
    rng = np.random.default_rng(outlook.day.toordinal())
    peaks = _simulate_forecast_days(outlook, runs, rng)
    rival = np.full(DRAWS, outlook.month_high)
    if peaks.shape[1] > 1:
        rival = np.maximum(rival, peaks[:, 1:].max(axis=1))
    if days_left(outlook.day) > FORECAST_DAYS:
        rival = np.maximum(rival, outlook.week_average * rng.choice(later_ratios, DRAWS))
    return float(np.mean(peaks[:, 0] > rival))


def _simulate_forecast_days(outlook: Outlook, runs: PastRuns, rng: np.random.Generator) -> Floats:
    picked_runs = rng.integers(0, len(runs.error), DRAWS)
    columns: list[Floats] = []
    for i in range(min(FORECAST_DAYS, days_left(outlook.day))):
        # Forecasts far above recent demand have tended to be too high. The fitted line takes that out.
        slope, intercept = np.polyfit(runs.surprise[:, i], runs.error[:, i], 1)
        noise = runs.error[:, i] - (intercept + slope * runs.surprise[:, i])
        surprise = np.log(outlook.daily_peaks[i] / outlook.week_average)
        columns.append(outlook.daily_peaks[i] * np.exp(intercept + slope * surprise + noise[picked_runs]))
    return np.column_stack(columns)


def collect_past_runs(forecast: pd.DataFrame, actual: pd.Series, day: pd.Timestamp) -> PastRuns:
    """Use only runs whose whole week was over before `day`. `forecast` has one column per lead."""
    week_average = actual.rolling(7).mean()
    surprise: dict[int, pd.Series] = {}
    error: dict[int, pd.Series] = {}
    for lead in range(1, FORECAST_DAYS + 1):
        run = forecast[lead]
        started = pd.DatetimeIndex(run.index) - (lead - 1) * ONE_DAY
        average_then = week_average.reindex(started - ONE_DAY).to_numpy()
        surprise[lead] = pd.Series(np.log(run.to_numpy() / average_then), index=started)
        error[lead] = pd.Series(np.log(actual.reindex(run.index).to_numpy() / run.to_numpy()), index=started)
    both = pd.concat({"surprise": pd.DataFrame(surprise), "error": pd.DataFrame(error)}, axis=1)
    finished = both[: day - FORECAST_DAYS * ONE_DAY].dropna().tail(MAX_PAST_RUNS)
    if len(finished) < MIN_PAST_RUNS:
        raise ValueError(f"only {len(finished)} finished runs before {day:%Y-%m-%d}, need {MIN_PAST_RUNS}")
    return PastRuns(finished["surprise"].to_numpy(np.float64), finished["error"].to_numpy(np.float64))


def later_month_ratios(actual: pd.Series, day: pd.Timestamp) -> Floats:
    """How high the days beyond the forecast went in earlier years, relative to the week before."""
    beyond = days_left(day) - FORECAST_DAYS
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


def days_left(day: pd.Timestamp) -> int:
    """Days remaining in the month, counting `day`."""
    return day.days_in_month - day.day + 1
