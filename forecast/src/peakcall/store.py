"""Assemble the downloaded files into the tables the model needs."""

from dataclasses import dataclass
from pathlib import Path

import pandas as pd

from peakcall import sources
from peakcall.load_model import Inputs
from peakcall.tables import by_day, fill_skipped_hour


@dataclass(frozen=True)
class Demand:
    """Hourly demand in MW, indexed by UTC hour."""

    actual: pd.Series
    ercot_today: pd.Series
    ercot_week: pd.Series


def history(folder: Path) -> pd.Series:
    """Settled demand from the yearly files, then the daily reports for the weeks they do not cover yet."""
    yearly = [sources.native_load(path) for path in sorted(folder.glob("Native_Load_*.xlsx"))]
    if not yearly:
        raise FileNotFoundError(f"no Native Load files in {folder}, run `peakcall fetch` first")
    settled = pd.concat(yearly).sort_index()
    daily = [sources.daily_actuals(path.read_text()) for path in sorted((folder / "daily").glob("*.csv"))]
    return settled.combine_first(pd.concat(daily).sort_index()) if daily else settled


def demand(folder: Path) -> Demand:
    """Everything known about demand right now."""
    actual, ercot_today = sources.today_so_far((folder / "today.csv").read_text())
    week = sources.ercot_forecast((folder / "ercot_forecast.csv").read_text())
    return Demand(history(folder).combine_first(actual), ercot_today, week)


def weather(folder: Path) -> pd.DataFrame:
    """Texas-wide hourly temperature: column 0 is the latest estimate, k the forecast from k days before."""
    cities: dict[str, pd.DataFrame] = {}
    for city in sources.CITIES:
        parts = [sources.city_weather(path.read_text()) for path in sorted(folder.glob(f"m_{city}_*.json"))]
        if not parts:
            raise FileNotFoundError(f"no weather for {city} in {folder}, run `peakcall fetch` first")
        joined = pd.concat(parts)
        cities[city] = joined[~joined.index.duplicated(keep="last")]
    return sources.texas_weather(cities)


def inputs(load: pd.Series, temperature: pd.DataFrame) -> Inputs:
    """Day-by-hour tables for the model."""
    return Inputs(
        load=fill_skipped_hour(by_day(load)),
        temps={lead: fill_skipped_hour(by_day(temperature[lead])) for lead in range(8)},
    )
