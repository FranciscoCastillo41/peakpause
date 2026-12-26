from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import pandas as pd

from peakcall import sources
from peakcall.load_model import LEADS, Inputs
from peakcall.tables import ONE_DAY, day_by_hour, on_day

# Calls are made at 18:00 at the earliest, and a weather run takes some hours to publish. A forecast
# "from k days before" 13:00 tomorrow could have come out after the call, so later hours use one a day older.
LAST_HOUR_KNOWN_AT_CALL = 12


@dataclass(frozen=True)
class Demand:
    actual: pd.Series
    ercot_today: pd.Series
    ercot_week: pd.Series
    ercot_day_ahead: pd.Series


def load_demand(folder: Path) -> Demand:
    actual, ercot_today = sources.read_actuals_and_forecast((folder / "today.csv").read_text())
    ercot_week = sources.read_ercot_forecast((folder / "ercot_forecast.csv").read_text())
    history = load_history(folder).combine_first(actual)
    return Demand(history, ercot_today, ercot_week, load_ercot_day_ahead(folder))


def load_ercot_day_ahead(folder: Path) -> pd.Series:
    archived = [
        sources.read_ercot_day_ahead(path.read_text())
        for path in _matching_files(folder / "ercot_day_ahead", "*.csv")
    ]
    recent = [
        on_day(sources.read_ercot_forecast(path.read_text()), pd.Timestamp(path.stem) + ONE_DAY)
        for path in _matching_files(folder / "ercot_afternoon", "*.csv")
    ]
    return pd.concat(archived).sort_index().combine_first(pd.concat(recent).sort_index())


def load_history(folder: Path) -> pd.Series:
    yearly = [sources.read_yearly_load(path) for path in _matching_files(folder, "Native_Load_*.xlsx")]
    # Yearly files are settled, so they win where both cover an hour.
    return pd.concat(yearly).sort_index().combine_first(load_daily_actuals(folder))


def load_daily_actuals(folder: Path) -> pd.Series:
    files = _matching_files(folder / "daily", "*.csv")
    return pd.concat([sources.read_daily_actuals(path.read_text()) for path in files]).sort_index()


def load_prices(folder: Path) -> pd.DataFrame:
    # Each workbook takes about half a minute to parse.
    with ProcessPoolExecutor() as pool:
        return pd.concat(pool.map(sources.read_yearly_prices, _matching_files(folder / "prices", "*.xlsx")))


def load_weather(folder: Path) -> pd.DataFrame:
    months = [
        sources.read_weather(path.read_text()) for path in _matching_files(folder / "weather", "*.json")
    ]
    hours = pd.concat(months)
    # A running month's file reaches into the next month, whose own file is newer.
    return hours[~hours.index.duplicated(keep="last")]


def build_inputs(load: pd.Series, temperature: pd.DataFrame, ercot: pd.Series | None = None) -> Inputs:
    by_age = {age: day_by_hour(temperature[age]) for age in sources.TEMPERATURE_BY_AGE}
    temps = {0: by_age[0]} | _known_at_call(by_age)
    if ercot is None:
        return Inputs(day_by_hour(load), temps)
    return Inputs(day_by_hour(load), temps, day_by_hour(ercot))


def _known_at_call(by_age: dict[int, pd.DataFrame]) -> dict[int, pd.DataFrame]:
    known: dict[int, pd.DataFrame] = {}
    for lead in LEADS:
        known[lead] = by_age[lead].copy()
        known[lead].loc[:, LAST_HOUR_KNOWN_AT_CALL + 1 :] = by_age[lead + 1].loc[
            :, LAST_HOUR_KNOWN_AT_CALL + 1 :
        ]
        known[lead] = known[lead].dropna()
    return known


def _matching_files(folder: Path, pattern: str) -> list[Path]:
    files = sorted(folder.glob(pattern))
    if not files:
        raise FileNotFoundError(f"nothing matches {pattern} in {folder}, run `peakcall fetch` first")
    return files
