from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from peakcall import ledger, live
from peakcall.load_model import Inputs
from peakcall.store import Demand
from peakcall.tables import ZONE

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
    call = live.tomorrow(*evening, NOW, 6260.84)
    assert call["day"] == "2023-08-15"
    assert call["hours_of_today_estimated"] == 4
    assert 0 <= call["chance"] <= 1
    assert abs(call["forecast_peak_mw"] / call["ercot_forecast_peak_mw"] - 1) < 0.15
    ledger.append(tmp_path / "calls.jsonl", call)


def test_waits_for_the_evening(evening: tuple[Demand, pd.DataFrame]) -> None:
    with pytest.raises(ValueError, match="too early"):
        live.tomorrow(*evening, NOW.replace(hour=12), 6260.84)


def test_refuses_a_stale_feed(evening: tuple[Demand, pd.DataFrame]) -> None:
    demand, weather = evening
    stale = Demand(demand.actual[: NOW - pd.Timedelta(hours=12)], demand.ercot_today, demand.ercot_week)
    with pytest.raises(ValueError, match="stale"):
        live.tomorrow(stale, weather, NOW, 6260.84)


def test_refuses_missing_weather(evening: tuple[Demand, pd.DataFrame]) -> None:
    demand, weather = evening
    with pytest.raises(ValueError, match="no weather forecast"):
        live.tomorrow(demand, weather[: NOW + pd.Timedelta(days=3)], NOW, 6260.84)


def test_estimates_never_replace_real_hours(evening: tuple[Demand, pd.DataFrame]) -> None:
    demand, _ = evening
    wrong = Demand(demand.actual, demand.ercot_today * np.nan, demand.ercot_week)
    with pytest.raises(ValueError, match="rest of today"):
        live.tomorrow(wrong, evening[1], NOW, 6260.84)
