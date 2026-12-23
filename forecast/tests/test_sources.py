import json
from collections.abc import Sequence
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from peakcall import sources, store
from peakcall.tables import day_by_hour, values_on

HEADER = "OperDay,HourEnding,TOTAL,DSTFlag\n"


def test_the_repeated_autumn_hour_becomes_two_hours() -> None:
    rows = [f"11/01/2026,{hour:02d}:00,100,N" for hour in range(1, 25)]
    rows.insert(2, "11/01/2026,02:00,200,Y")
    series = sources.read_daily_actuals(HEADER + "\n".join(rows))
    assert len(series) == 25
    assert values_on(day_by_hour(series), pd.Timestamp("2026-11-01"))[:3].tolist() == [100, 150, 100]


def test_the_skipped_spring_hour_is_filled_from_its_neighbours() -> None:
    hours = pd.date_range("2026-03-08", periods=23, freq="h", tz="America/Chicago").tz_convert("UTC")
    table = day_by_hour(pd.Series(np.arange(23.0), index=hours))
    assert table.iloc[0].tolist() == [0, 1, 1.5, *range(2, 23)]


def test_a_day_with_a_longer_gap_is_emptied_whole() -> None:
    hours = pd.date_range("2026-06-01", periods=72, freq="h", tz="America/Chicago").tz_convert("UTC")
    series = pd.Series(1.0, index=hours).drop(hours[29:33])
    assert day_by_hour(series).isna().all(axis=1).tolist() == [False, True, False]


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
    actual, forecast = sources.read_actuals_and_forecast(text)
    assert (len(actual), len(forecast)) == (1, 2)


def test_eias_web_page_for_a_missing_file_counts_as_not_published() -> None:
    with pytest.raises(sources.NotPublishedError):
        sources.keep_ercot_day_ahead("<!doctype html>\n<html>\n<title>EIA</title>\n</html>\n")


def test_ercots_archived_forecast_is_kept_by_the_start_of_each_hour() -> None:
    header = "Balancing Authority,UTC Time at End of Hour,Demand (MW),Demand Forecast (MW)\n"
    text = (
        header
        + 'CISO,1/1/2026 7:00:00 AM,1,2\nERCO,1/1/2026 7:00:00 AM,1,"47,036"\nERCO,1/1/2026 8:00:00 AM,1,\n'
    )
    forecast = sources.read_ercot_day_ahead(sources.keep_ercot_day_ahead(text))
    assert forecast.to_dict() == {pd.Timestamp("2026-01-01 06:00", tz="UTC"): 47036.0}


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
