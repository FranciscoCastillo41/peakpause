import csv
import io
import json
import re
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

from peakcall.tables import ZONE


@dataclass(frozen=True)
class City:
    latitude: float
    longitude: float
    weight: float


# Weights roughly follow population. They were set before any scoring and never tuned.
CITIES = {
    "dallas": City(32.78, -96.80, 0.38),
    "houston": City(29.76, -95.37, 0.30),
    "sanantonio": City(29.42, -98.49, 0.12),
    "austin": City(30.27, -97.74, 0.10),
    "midland": City(31.99, -102.08, 0.10),
}


OLDEST_WEATHER_FORECAST = 7
TEMPERATURE_BY_AGE = {0: "temperature_2m"} | {
    age: f"temperature_2m_previous_day{age}" for age in range(1, OLDEST_WEATHER_FORECAST + 1)
}


def read_yearly_load(workbook: Path) -> pd.Series:
    frame = pd.read_excel(workbook)
    label = str(frame.iloc[0, 0])
    year = re.search(r"\b(20\d\d)\b", label)
    if year is None:
        raise ValueError(f"no year in the first row of {workbook.name}: {label!r}")
    # Rows are consecutive real hours, while labels are ambiguous in autumn. So count hours, not labels.
    start = pd.Timestamp(f"{year[1]}-01-01", tz=ZONE).tz_convert("UTC")
    hours = pd.date_range(start, periods=len(frame), freq="h")
    return pd.Series(frame["ERCOT"].astype(float).to_numpy(), index=hours)


PRICE_ZONES = {"west": "LZ_WEST", "north": "LZ_NORTH", "south": "LZ_SOUTH", "houston": "LZ_HOUSTON"}
QUARTER_HOUR = pd.Timedelta(minutes=15)


def read_yearly_prices(workbook: Path) -> pd.DataFrame:
    """Settled dollars per MWh in each zone, by when the quarter hour ended and its price was known."""
    rows = pd.concat(pd.read_excel(workbook, sheet_name=None).values()).rename(columns=str.strip)
    quarter = ["Delivery Date", "Delivery Hour", "Delivery Interval", "Repeated Hour Flag"]
    # Every zone is listed a second time as LZEW, weighted by use. It differs by cents and isn't shown live.
    zones = rows[rows["Settlement Point Type"] == "LZ"].pivot(
        index=quarter, columns="Settlement Point Name", values="Settlement Point Price"
    )
    label = zones.index.to_frame(index=False)
    minutes = (label["Delivery Hour"] - 1) * 60 + label["Delivery Interval"] * 15 - 15
    starts = pd.DatetimeIndex(pd.to_datetime(label["Delivery Date"]) + pd.to_timedelta(minutes, unit="min"))
    is_first_autumn_hour = (label["Repeated Hour Flag"] != "Y").to_numpy()
    ends = starts.tz_localize(ZONE, ambiguous=is_first_autumn_hour).tz_convert("UTC") + QUARTER_HOUR
    prices = pd.DataFrame({name: zones[point].to_numpy() for name, point in PRICE_ZONES.items()}, index=ends)
    prices = prices.sort_index()
    if prices.isna().any(axis=None) or not prices.index.to_series().diff()[1:].eq(QUARTER_HOUR).all():
        raise ValueError(f"{workbook.name} has missing or repeated quarter hours")
    return prices


def read_daily_actuals(text: str) -> pd.Series:
    rows = csv.DictReader(io.StringIO(text))
    return _sorted({_hour_start(r["OperDay"], r): float(r["TOTAL"]) for r in rows})


def read_actuals_and_forecast(text: str) -> tuple[pd.Series, pd.Series]:
    actual: dict[pd.Timestamp, float] = {}
    forecast: dict[pd.Timestamp, float] = {}
    for row in csv.DictReader(io.StringIO(text)):
        hour = _hour_start(row["DeliveryDate"], row)
        if row["ActualLoad"]:
            actual[hour] = float(row["ActualLoad"])
        if row["CurrentDayForecast"]:
            forecast[hour] = float(row["CurrentDayForecast"])
    return _sorted(actual), _sorted(forecast)


def read_ercot_forecast(text: str) -> pd.Series:
    rows = csv.DictReader(io.StringIO(text))
    in_use = [r for r in rows if r["InUseFlag"] == "Y"]
    return _sorted({_hour_start(r["DeliveryDate"], r): float(r["SystemTotal"]) for r in in_use})


class NotPublishedError(Exception):
    pass


def keep_ercot_day_ahead(text: str) -> str:
    """Cut the national file down to the two columns about ERCOT that are used here."""
    # For a file that doesn't exist yet, EIA answers with a web page instead of an error.
    rows = [r for r in csv.DictReader(io.StringIO(text)) if r.get("Balancing Authority") == "ERCO"]
    if not rows:
        raise NotPublishedError("EIA's answer has no rows for ERCOT")
    columns = ["UTC Time at End of Hour", "Demand Forecast (MW)"]
    return pd.DataFrame(rows)[columns].to_csv(index=False)


def read_ercot_day_ahead(text: str) -> pd.Series:
    frame = pd.read_csv(io.StringIO(text), thousands=",")
    ends = pd.to_datetime(frame["UTC Time at End of Hour"], format="mixed", utc=True)
    hours = pd.DatetimeIndex(ends) - pd.Timedelta(hours=1)
    return pd.Series(frame["Demand Forecast (MW)"].to_numpy(np.float64), index=hours).dropna()


def read_weather(text: str) -> pd.DataFrame:
    """City average. Column 0 is the newest estimate of each hour, column k the forecast k days before."""
    cities = [place["hourly"] for place in json.loads(text)]
    weights = np.array([city.weight for city in CITIES.values()])
    index = pd.DatetimeIndex(pd.to_datetime(cities[0]["time"], utc=True))
    # A matrix product keeps an hour empty when any city is missing it.
    average = {
        age: weights @ np.array([c[name] for c in cities], dtype=float)
        for age, name in TEMPERATURE_BY_AGE.items()
    }
    return pd.DataFrame(average, index=index)


def _hour_start(date: str, row: Mapping[str, str]) -> pd.Timestamp:
    hour = int(row["HourEnding"].split(":")[0]) - 1
    naive = pd.Timestamp(date) + pd.Timedelta(hours=hour)
    # ERCOT flags the second of the two autumn hours, which is the one on standard time.
    return naive.tz_localize(ZONE, ambiguous=row["DSTFlag"] != "Y").tz_convert("UTC")


def _sorted(values: Mapping[pd.Timestamp, float]) -> pd.Series:
    return pd.Series(dict(values), dtype=float).sort_index()
