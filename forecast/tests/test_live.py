from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from peakcall import ledger, live, load_model
from peakcall.load_model import Inputs
from peakcall.store import Demand
from peakcall.tables import ONE_DAY, ZONE, values_on

NOW = pd.Timestamp("2023-08-14 20:10", tz=ZONE)


def _hourly(table: pd.DataFrame) -> pd.Series:
    hours = pd.date_range(table.index[0], periods=table.size, freq="h", tz="Etc/GMT+6").tz_convert("UTC")
    return pd.Series(table.to_numpy().ravel(), index=hours)


@pytest.fixture(scope="module")
def evening(grid: Inputs) -> tuple[Demand, pd.DataFrame]:
    load = _hourly(grid.load)
    week = load[NOW - pd.Timedelta(days=1) : NOW + pd.Timedelta(days=9)]
    weather = pd.DataFrame({lead: _hourly(table) for lead, table in grid.temps.items()})
    return Demand(load[: NOW - pd.Timedelta(hours=1)], week, week), weather


def test_makes_a_call_the_log_accepts(evening: tuple[Demand, pd.DataFrame], tmp_path: Path) -> None:
    call = live.call_tomorrow(*evening, NOW, 6260.84)
    assert call["day"] == "2023-08-15"
    assert call["hours_of_today_estimated"] == 4
    assert 0 <= call["chance"] <= 1
    assert abs(call["forecast_peak_mw"] / call["ercot_forecast_peak_mw"] - 1) < 0.15
    ledger.append(tmp_path / "calls.jsonl", call)


def test_waits_for_the_evening(evening: tuple[Demand, pd.DataFrame]) -> None:
    with pytest.raises(ValueError, match="too early"):
        live.call_tomorrow(*evening, NOW.replace(hour=12), 6260.84)


def test_refuses_a_stale_feed(evening: tuple[Demand, pd.DataFrame]) -> None:
    demand, weather = evening
    stale = Demand(demand.actual[: NOW - pd.Timedelta(hours=12)], demand.ercot_today, demand.ercot_week)
    with pytest.raises(ValueError, match="stale"):
        live.call_tomorrow(stale, weather, NOW, 6260.84)


def test_refuses_missing_weather(evening: tuple[Demand, pd.DataFrame]) -> None:
    demand, weather = evening
    with pytest.raises(ValueError, match="no weather forecast"):
        live.call_tomorrow(demand, weather[: NOW + pd.Timedelta(days=3)], NOW, 6260.84)


def test_estimates_fill_only_the_hours_not_measured_yet(evening: tuple[Demand, pd.DataFrame]) -> None:
    demand, _ = evening
    today = NOW.tz_localize(None).normalize()
    wild = Demand(demand.actual, demand.ercot_today * 0 + 1.0, demand.ercot_week)
    load, estimated = live.fill_rest_of_today(wild, today)
    assert estimated == 4
    assert (load.iloc[-4:] == 1.0).all()
    pd.testing.assert_series_equal(load.iloc[:-4], demand.actual, check_freq=False)


def test_coming_days_use_the_newest_forecast_and_past_days_keep_theirs(grid: Inputs) -> None:
    day = pd.Timestamp("2023-08-15")
    temps = live.use_newest_weather(grid, day).temps
    for lead in load_model.LEADS:
        target = day + (lead - 1) * ONE_DAY
        assert np.array_equal(values_on(temps[lead], target), values_on(grid.temps[0], target))
        assert temps[lead].index[-1] == target
        pd.testing.assert_frame_equal(temps[lead][: target - ONE_DAY], grid.temps[lead][: target - ONE_DAY])
    assert temps[0].index[-1] == day - ONE_DAY
