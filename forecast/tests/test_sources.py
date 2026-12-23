import json
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from peakcall import sources, store
from peakcall.tables import by_day, fill_skipped_hour

HEADER = "OperDay,HourEnding,TOTAL,DSTFlag\n"


def test_the_repeated_autumn_hour_becomes_two_hours() -> None:
    text = HEADER + "11/01/2026,02:00,100,N\n11/01/2026,02:00,200,Y\n11/01/2026,03:00,300,N\n"
    series = sources.daily_actuals(text)
    assert [f"{t:%H:%M}" for t in series.index] == ["06:00", "07:00", "08:00"]
    assert by_day(series).loc[pd.Timestamp("2026-11-01"), 1] == 150


def test_the_skipped_spring_hour_is_filled_from_its_neighbours() -> None:
    hours = pd.date_range("2026-03-08", periods=23, freq="h", tz="America/Chicago").tz_convert("UTC")
    table = fill_skipped_hour(by_day(pd.Series(np.arange(23.0), index=hours)))
    assert table.iloc[0].tolist() == [0, 1, 1.5, *range(2, 23)]


def test_a_longer_gap_stays_empty() -> None:
    hours = pd.date_range("2026-06-01", periods=24, freq="h", tz="America/Chicago").tz_convert("UTC")
    series = pd.Series(1.0, index=hours).drop(hours[5:9])
    assert fill_skipped_hour(by_day(series)).isna().any(axis=None)


def test_only_the_forecast_model_in_use_is_read() -> None:
    text = (
        "DeliveryDate,HourEnding,SystemTotal,Model,InUseFlag,DSTFlag\n"
        "12/22/2026,1:00,47036.8,A3,N,N\n12/22/2026,1:00,46000.5,X,Y,N\n"
    )
    assert sources.ercot_forecast(text).tolist() == [46000.5]


def test_hours_that_have_not_happened_are_not_zero() -> None:
    text = (
        "DeliveryDate,HourEnding,CurrentDayForecast,ActualLoad,DSTFlag\n"
        "12/22/2026,19,54464.4,54540.4,N\n12/22/2026,20,53974.9,,N\n"
    )
    actual, forecast = sources.today_so_far(text)
    assert (len(actual), len(forecast)) == (1, 2)


def test_an_hour_one_city_misses_stays_empty() -> None:
    def city(values: list[float | None]) -> pd.DataFrame:
        hourly: dict[str, object] = {
            "time": ["2026-01-01T00:00", "2026-01-01T01:00"],
            "temperature_2m": values,
        }
        hourly |= {f"temperature_2m_previous_day{k}": values for k in range(1, 8)}
        return sources.city_weather(json.dumps({"hourly": hourly}))

    cities = {name: city([10.0, 20.0]) for name in sources.CITIES}
    assert sources.texas_weather(cities)[0].tolist() == pytest.approx([10.0, 20.0])
    cities["midland"] = city([10.0, None])
    assert np.isnan(sources.texas_weather(cities)[0].iloc[1])


def test_store_says_what_to_do_when_there_is_no_data(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError, match="peakcall fetch"):
        store.history(tmp_path)
