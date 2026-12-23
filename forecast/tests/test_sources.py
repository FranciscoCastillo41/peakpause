import json
from collections.abc import Sequence
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from peakcall import sources, store
from peakcall.tables import day_by_hour

HEADER = "OperDay,HourEnding,TOTAL,DSTFlag\n"


def test_the_repeated_autumn_hour_becomes_two_hours() -> None:
    text = HEADER + "11/01/2026,02:00,100,N\n11/01/2026,02:00,200,Y\n11/01/2026,03:00,300,N\n"
    series = sources.read_daily_actuals(text)
    assert [f"{t:%H:%M}" for t in series.index] == ["06:00", "07:00", "08:00"]
    assert day_by_hour(series).loc[pd.Timestamp("2026-11-01"), 1] == 150


def test_the_skipped_spring_hour_is_filled_from_its_neighbours() -> None:
    hours = pd.date_range("2026-03-08", periods=23, freq="h", tz="America/Chicago").tz_convert("UTC")
    table = day_by_hour(pd.Series(np.arange(23.0), index=hours))
    assert table.iloc[0].tolist() == [0, 1, 1.5, *range(2, 23)]


def test_a_longer_gap_stays_empty() -> None:
    hours = pd.date_range("2026-06-01", periods=24, freq="h", tz="America/Chicago").tz_convert("UTC")
    series = pd.Series(1.0, index=hours).drop(hours[5:9])
    assert (day_by_hour(series)).isna().any(axis=None)


def test_only_the_forecast_model_in_use_is_read() -> None:
    text = (
        "DeliveryDate,HourEnding,SystemTotal,Model,InUseFlag,DSTFlag\n"
        "12/22/2026,1:00,47036.8,A3,N,N\n12/22/2026,1:00,46000.5,X,Y,N\n"
    )
    assert sources.read_ercot_forecast(text).tolist() == [46000.5]


def test_hours_that_have_not_happened_are_not_zero() -> None:
    text = (
        "DeliveryDate,HourEnding,CurrentDayForecast,ActualLoad,DSTFlag\n"
        "12/22/2026,19,54464.4,54540.4,N\n12/22/2026,20,53974.9,,N\n"
    )
    actual, forecast = sources.read_hourly_actuals(text)
    assert (len(actual), len(forecast)) == (1, 2)


def _weather(temperatures: Sequence[Sequence[float | None]]) -> str:
    times = ["2026-01-01T00:00", "2026-01-01T01:00"]
    names = ["temperature_2m", *(f"temperature_2m_previous_day{k}" for k in range(1, 8))]
    return json.dumps([{"hourly": {"time": times} | dict.fromkeys(names, city)} for city in temperatures])


def test_weather_is_a_weighted_average_of_the_cities() -> None:
    weather = sources.read_weather(_weather([[10.0, 20.0], *[[0.0, 20.0]] * 4]))
    assert weather[7].tolist() == pytest.approx([3.8, 20.0])


def test_an_hour_one_city_misses_stays_empty() -> None:
    weather = sources.read_weather(_weather([*[[10.0, 20.0]] * 4, [10.0, None]]))
    assert weather[0].isna().tolist() == [False, True]


def test_store_says_what_to_do_when_there_is_no_data(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError, match="peakcall fetch"):
        store.load_history(tmp_path)
