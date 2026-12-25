from dataclasses import replace
from pathlib import Path

import pandas as pd
import pytest

from peakcall import ledger, live, load_model, store
from peakcall.forecasts import predict_months, to_forecasts
from peakcall.load_model import Inputs
from peakcall.store import Demand
from peakcall.tables import ZONE, daily_peak, day_by_hour, values_on

AUGUST = pd.Period("2023-08", "M")
NOW = pd.Timestamp("2023-08-14 20:10", tz=ZONE)


def _hourly(table: pd.DataFrame) -> pd.Series:
    hours = pd.date_range(table.index[0], periods=table.size, freq="h", tz="Etc/GMT+6").tz_convert("UTC")
    return pd.Series(table.to_numpy().ravel(), index=hours)


@pytest.fixture(scope="module")
def evening(grid_with_ercot: Inputs) -> tuple[Demand, pd.DataFrame]:
    load = _hourly(grid_with_ercot.load)
    week = load[NOW - pd.Timedelta(days=1) : NOW + pd.Timedelta(days=9)]
    weather = pd.DataFrame({lead: _hourly(table) for lead, table in grid_with_ercot.temps.items()})
    known_today = _hourly(grid_with_ercot.ercot)[
        : pd.Timestamp("2023-08-16", tz=ZONE) - pd.Timedelta(hours=1)
    ]
    return Demand(load[: NOW - pd.Timedelta(hours=1)], week, week, known_today), weather


def test_makes_a_call_the_log_accepts(evening: tuple[Demand, pd.DataFrame], tmp_path: Path) -> None:
    call = live.call_tomorrow(*evening, NOW, 6260.84)
    assert call["day"] == "2023-08-15"
    assert call["hours_of_today_estimated"] == 4
    assert 0 <= call["chance"] <= 1
    assert abs(call["forecast_peak_mw"] / call["ercot_forecast_peak_mw"] - 1) < 0.15
    assert max(call["hourly_forecast_mw"]) == call["forecast_peak_mw"]
    assert (len(call["hourly_forecast_mw"]), len(call["ahead_mw"]), call["range_percent"]) == (24, 6, 80)
    assert all(low < middle < high for low, middle, high in [*call["ahead_mw"], call["later_mw"]])
    ledger.append(tmp_path / "calls.jsonl", call)


def test_logs_what_the_page_reads(evening: tuple[Demand, pd.DataFrame]) -> None:
    call = live.call_tomorrow(*evening, NOW, 6260.84)
    # `readLog` in site/src/data/calls.ts. The log only grows, so a field missing from an entry stays missing.
    page_reads = {"day", "chance", "window_start", "hourly_forecast_mw", "ahead_mw", "later_mw"}
    assert page_reads | {"peaks_so_far_mw", "highest_hours_so_far"} <= call.keys()
    assert len(call["peaks_so_far_mw"]) == len(call["highest_hours_so_far"]) == NOW.day
    assert max(call["peaks_so_far_mw"]) == call["month_high_mw"]
    assert [max(day) for day in call["hourly_so_far_mw"]] == call["peaks_so_far_mw"]
    assert [day.index(max(day)) for day in call["hourly_so_far_mw"]] == call["highest_hours_so_far"]
    assert {len(day) for day in call["hourly_so_far_mw"]} == {24}


def test_logs_the_measured_last_day_of_the_month_before(evening: tuple[Demand, pd.DataFrame]) -> None:
    by_day = day_by_hour(evening[0].actual)
    logged = live.call_tomorrow(*evening, NOW, 6260.84)["last_month_end_hourly_mw"]
    assert logged == [round(value) for value in values_on(by_day, pd.Timestamp("2023-07-31"))]


def test_a_month_end_without_demand_is_logged_as_missing(evening: tuple[Demand, pd.DataFrame]) -> None:
    by_day = day_by_hour(evening[0].actual).drop(pd.Timestamp("2023-07-31"))
    logged = live._describe_month_so_far(by_day, pd.Timestamp("2023-08-02"))  # pyright: ignore[reportPrivateUsage]
    assert logged["last_month_end_hourly_mw"] is None


def test_the_last_evening_of_a_month_logs_the_whole_month(evening: tuple[Demand, pd.DataFrame]) -> None:
    demand, _ = evening
    by_day = day_by_hour(demand.actual)
    logged = live._describe_month_so_far(by_day, pd.Timestamp("2023-07-31"))  # pyright: ignore[reportPrivateUsage]
    assert logged["peaks_so_far_mw"] == [
        round(peak) for peak in daily_peak(by_day["2023-07-01":"2023-07-31"])
    ]
    assert len(logged["highest_hours_so_far"]) == 31


def test_a_day_with_missing_hours_does_not_cost_the_first_call_of_a_month(
    evening: tuple[Demand, pd.DataFrame],
) -> None:
    demand, weather = evening
    now = pd.Timestamp("2023-07-31 20:10", tz=ZONE)
    actual = demand.actual[: now - pd.Timedelta(hours=1)].copy()
    actual[pd.Timestamp("2023-07-05 09:00", tz=ZONE) : pd.Timestamp("2023-07-05 15:00", tz=ZONE)] = float(
        "nan"
    )
    week = demand.actual[now - pd.Timedelta(days=1) : now + pd.Timedelta(days=9)]
    call = live.call_tomorrow(Demand(actual, week, week, demand.ercot_day_ahead), weather, now, 6260.84)
    assert call["day"] == "2023-08-01"
    assert [day for day, peak in enumerate(call["peaks_so_far_mw"], 1) if peak is None] == [5]
    assert [day for day, hour in enumerate(call["highest_hours_so_far"], 1) if hour is None] == [5]
    assert [day for day, hours in enumerate(call["hourly_so_far_mw"], 1) if hours is None] == [5]


def test_waits_for_the_evening(evening: tuple[Demand, pd.DataFrame]) -> None:
    with pytest.raises(ValueError, match="too early"):
        live.call_tomorrow(*evening, NOW.replace(hour=12), 6260.84)


def test_refuses_a_stale_feed(evening: tuple[Demand, pd.DataFrame]) -> None:
    demand, weather = evening
    stale = replace(demand, actual=demand.actual[: NOW - pd.Timedelta(hours=12)])
    with pytest.raises(ValueError, match="stale"):
        live.call_tomorrow(stale, weather, NOW, 6260.84)


def test_refuses_missing_weather(evening: tuple[Demand, pd.DataFrame]) -> None:
    demand, weather = evening
    with pytest.raises(ValueError, match="missing demand or forecast"):
        live.call_tomorrow(demand, weather[: NOW + pd.Timedelta(days=3)], NOW, 6260.84)


def test_estimates_fill_only_the_hours_not_measured_yet(evening: tuple[Demand, pd.DataFrame]) -> None:
    demand, _ = evening
    today = NOW.tz_localize(None).normalize()
    wild = replace(demand, ercot_today=demand.ercot_today * 0 + 1.0)
    load, estimated = live.fill_unmeasured_hours(wild, today)
    assert estimated == 4
    assert (load.iloc[-4:] == 1.0).all()
    pd.testing.assert_series_equal(load.iloc[:-4], demand.actual, check_freq=False)


def test_live_and_replayed_calls_agree(grid_with_ercot: Inputs, evening: tuple[Demand, pd.DataFrame]) -> None:
    call = live.call_tomorrow(*evening, NOW, 6260.84)
    inputs = store.build_inputs(_hourly(grid_with_ercot.load), evening[1], _hourly(grid_with_ercot.ercot))
    rows = load_model.build_rows(inputs)
    replayed = to_forecasts(predict_months(rows, AUGUST, AUGUST))
    day = pd.Timestamp(call["day"])
    # Live also trains on the running month, so the two agree closely but not exactly.
    assert call["forecast_peak_mw"] == pytest.approx(replayed.daily_peak_by_lead[1].loc[day], rel=0.02)


def test_a_missing_day_of_demand_stops_the_call(evening: tuple[Demand, pd.DataFrame]) -> None:
    demand, weather = evening
    gap = demand.actual.drop(demand.actual.index[-100:-93])
    with pytest.raises(ValueError, match="missing demand"):
        live.call_tomorrow(replace(demand, actual=gap), weather, NOW, 6260.84)


def test_refuses_with_a_hole_in_ercots_recent_forecasts(evening: tuple[Demand, pd.DataFrame]) -> None:
    demand, weather = evening
    kept = demand.ercot_day_ahead
    hole = (kept.index > NOW - pd.Timedelta(days=60)) & (kept.index < NOW - pd.Timedelta(days=30))
    with pytest.raises(ValueError, match="of the last 90 days"):
        live.call_tomorrow(replace(demand, ercot_day_ahead=kept[~hole]), weather, NOW, 6260.84)


def test_refuses_without_ercots_afternoon_forecast(evening: tuple[Demand, pd.DataFrame]) -> None:
    demand, weather = evening
    late = replace(demand, ercot_day_ahead=demand.ercot_day_ahead[: NOW + pd.Timedelta(hours=3)])
    with pytest.raises(ValueError, match="afternoon forecast for 2023-08-15 is missing"):
        live.call_tomorrow(late, weather, NOW, 6260.84)
