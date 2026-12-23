"""Read ERCOT's public load files and Open-Meteo's archived forecasts."""

import csv
import io
import json
import re
from collections.abc import Mapping
from pathlib import Path

import numpy as np
import pandas as pd

from peakcall.tables import ZONE

CITIES: dict[str, tuple[float, float, float]] = {
    "dallas": (32.78, -96.80, 0.38),
    "houston": (29.76, -95.37, 0.30),
    "sanantonio": (29.42, -98.49, 0.12),
    "austin": (30.27, -97.74, 0.10),
    "midland": (31.99, -102.08, 0.10),
}
"""Latitude, longitude and weight. Weights roughly follow where people live, set before any scoring."""


def native_load(workbook: Path) -> pd.Series:
    """Hourly demand from one of ERCOT's yearly Native Load workbooks.

    The rows are consecutive real hours, so the clock is rebuilt from the first row. That avoids
    guessing which of the two autumn hours a label means.
    """
    frame = pd.read_excel(workbook)
    label = str(frame.iloc[0, 0])
    match = re.search(r"\b(20\d\d)\b", label)
    if match is None:
        raise ValueError(f"no year in the first row of {workbook.name}: {label!r}")
    start = pd.Timestamp(f"{match[1]}-01-01", tz=ZONE).tz_convert("UTC")
    hours = pd.date_range(start, periods=len(frame), freq="h")
    return pd.Series(frame["ERCOT"].astype(float).to_numpy(), index=hours, name="load")


def _hour_start(date: str, hour_ending: str, repeated: str) -> pd.Timestamp:
    hour = int(hour_ending.split(":", maxsplit=1)[0]) - 1
    naive = pd.Timestamp(date) + pd.Timedelta(hours=hour)
    # ERCOT flags the second of the two autumn hours, which is the one on standard time.
    return naive.tz_localize(ZONE, ambiguous=repeated != "Y").tz_convert("UTC")


def _series(rows: Mapping[pd.Timestamp, float]) -> pd.Series:
    return pd.Series(dict(rows), dtype=float).sort_index()


def daily_actuals(text: str) -> pd.Series:
    """Hourly demand from report NP6-345, published each morning for the day before."""
    rows = csv.DictReader(io.StringIO(text))
    return _series(
        {_hour_start(r["OperDay"], r["HourEnding"], r["DSTFlag"]): float(r["TOTAL"]) for r in rows}
    )


def today_so_far(text: str) -> tuple[pd.Series, pd.Series]:
    """Actual demand, and ERCOT's current forecast, from the hourly load versus actual report."""
    actual: dict[pd.Timestamp, float] = {}
    forecast: dict[pd.Timestamp, float] = {}
    for r in csv.DictReader(io.StringIO(text)):
        hour = _hour_start(r["DeliveryDate"], r["HourEnding"], r["DSTFlag"])
        if r["ActualLoad"]:
            actual[hour] = float(r["ActualLoad"])
        if r["CurrentDayForecast"]:
            forecast[hour] = float(r["CurrentDayForecast"])
    return _series(actual), _series(forecast)


def ercot_forecast(text: str) -> pd.Series:
    """Seven-day hourly forecast from report NP3-565, using the model ERCOT marks as in use."""
    rows = csv.DictReader(io.StringIO(text))
    return _series(
        {
            _hour_start(r["DeliveryDate"], r["HourEnding"], r["DSTFlag"]): float(r["SystemTotal"])
            for r in rows
            if r["InUseFlag"] == "Y"
        }
    )


def city_weather(text: str) -> pd.DataFrame:
    """Hourly temperature for one place. Column 0 is the latest estimate, k the forecast k days before."""
    hourly = json.loads(text)["hourly"]
    columns = {0: hourly["temperature_2m"]} | {
        lead: hourly[f"temperature_2m_previous_day{lead}"] for lead in range(1, 8)
    }
    index = pd.DatetimeIndex(pd.to_datetime(hourly["time"], utc=True))
    return pd.DataFrame({k: np.array(v, dtype=float) for k, v in columns.items()}, index=index)


def texas_weather(cities: Mapping[str, pd.DataFrame]) -> pd.DataFrame:
    """Weighted average over the cities. An hour that any city misses stays empty."""
    parts = [cities[name] * weight for name, (_, _, weight) in CITIES.items()]
    total = parts[0]
    for part in parts[1:]:
        total = total + part
    return total.sort_index()
