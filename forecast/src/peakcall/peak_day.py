"""The chance that a day will hold the month's highest hour of demand."""

from dataclasses import dataclass

import numpy as np
import pandas as pd

from peakcall.tables import Floats

DRAWS = 4000
ERROR_DAYS = 365
MIN_ERROR_DAYS = 90
FORECAST_DAYS = 7


@dataclass(frozen=True)
class Outlook:
    """What is known the evening before a day, about that day and the rest of its month."""

    day: pd.Timestamp
    daily_peaks: Floats
    """Forecast highest hour of `day` and the six days after it, MW."""
    month_high: float
    """Highest hour so far this month, MW. Zero on the first day."""
    week_average: float
    """Average daily peak over the last seven known days, MW."""


def days_left(day: pd.Timestamp) -> int:
    """Days remaining in the month, counting `day`."""
    return int((day + pd.offsets.MonthEnd(0) - day).days) + 1


@dataclass(frozen=True)
class PastRuns:
    """How earlier forecasts turned out: one row per run, one column per day ahead."""

    surprise: Floats
    """Log of the forecast daily peak over the week average known at the time."""
    error: Floats
    """Log of the actual daily peak over the forecast."""


def past_runs(forecast: pd.DataFrame, actual: pd.Series, day: pd.Timestamp) -> PastRuns:
    """Collect the runs whose whole week had already happened before `day`.

    `forecast` has one row per target day and one column per lead, in MW. A run's seven errors stay
    in one row because they tend to share a sign.
    """
    week_average = actual.rolling(7).mean()
    surprise: dict[int, pd.Series] = {}
    error: dict[int, pd.Series] = {}
    for lead in range(1, FORECAST_DAYS + 1):
        back = pd.Timedelta(days=lead - 1)
        run = forecast[lead]
        started = pd.DatetimeIndex(run.index) - back
        known = week_average.reindex(started - pd.Timedelta(days=1)).to_numpy()
        surprise[lead] = pd.Series(np.log(run.to_numpy() / known), index=started)
        error[lead] = pd.Series(np.log(actual.reindex(run.index).to_numpy() / run.to_numpy()), index=started)
    both = pd.concat({"surprise": pd.DataFrame(surprise), "error": pd.DataFrame(error)}, axis=1)
    done = both[: day - pd.Timedelta(days=FORECAST_DAYS)].dropna().tail(ERROR_DAYS)
    if len(done) < MIN_ERROR_DAYS:
        raise ValueError(
            f"only {len(done)} finished forecast runs before {day:%Y-%m-%d}, need {MIN_ERROR_DAYS}"
        )
    return PastRuns(done["surprise"].to_numpy(np.float64), done["error"].to_numpy(np.float64))


def later_month_ratios(actual: pd.Series, day: pd.Timestamp) -> Floats:
    """For days past the forecast: how high the rest of the month went in earlier years.

    Each value is the highest daily peak from the eighth day to the month's end, over the average of
    the week before. Nearby start dates are used too, since single years are few.
    """
    beyond = days_left(day) - FORECAST_DAYS
    if beyond <= 0:
        return np.array([], dtype=np.float64)
    average = actual.rolling(7).mean()
    ratios: list[float] = []
    first = pd.Timestamp(actual.index[0]).year
    for year in range(first, day.year):
        same_date = pd.Timestamp(year=year, month=day.month, day=min(day.day, 28))
        for shift in range(-10, 11, 2):
            start = same_date + pd.Timedelta(days=shift)
            rest = actual[start + pd.Timedelta(days=7) : start + pd.Timedelta(days=6 + beyond)]
            before = average.get(start - pd.Timedelta(days=1), np.nan)
            if len(rest) == beyond and not np.isnan(before) and rest.notna().all():
                ratios.append(float(rest.max() / before))
    if not ratios:
        raise ValueError(f"no earlier year covers the rest of the month after {day:%Y-%m-%d}")
    return np.array(ratios)


def peak_chance(outlook: Outlook, runs: PastRuns, later_ratios: Floats, seed: int = 0) -> float:
    """Simulate the rest of the month many times and count how often `day` ends up highest.

    Forecasts far above recent demand have tended to be too high, so each lead's error is modelled as
    a straight line in the surprise, plus what is left over from a randomly chosen earlier run.
    """
    rng = np.random.default_rng(seed)
    ahead = min(FORECAST_DAYS, days_left(outlook.day))
    pick = rng.integers(0, len(runs.error), DRAWS)
    drawn = np.empty((DRAWS, ahead))
    for i in range(ahead):
        slope, intercept = np.polyfit(runs.surprise[:, i], runs.error[:, i], 1)
        left_over = runs.error[:, i] - intercept - slope * runs.surprise[:, i]
        surprise = np.log(outlook.daily_peaks[i] / outlook.week_average)
        drawn[:, i] = outlook.daily_peaks[i] * np.exp(intercept + slope * surprise + left_over[pick])
    rival = np.full(DRAWS, outlook.month_high)
    if ahead > 1:
        rival = np.maximum(rival, drawn[:, 1:].max(axis=1))
    if days_left(outlook.day) > FORECAST_DAYS:
        rival = np.maximum(rival, outlook.week_average * rng.choice(later_ratios, DRAWS))
    return float(np.mean(drawn[:, 0] > rival))
