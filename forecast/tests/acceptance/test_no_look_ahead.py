"""A replayed call may not change when the future changes."""

import numpy as np
import pandas as pd
import pytest

from peakcall import backtest, load_model, store
from peakcall.forecasts import Forecasts, build_outlook, predict_months, to_forecasts
from peakcall.load_model import Inputs
from peakcall.tables import ONE_DAY

AUGUST = pd.Period("2023-08", "M")


def _forecast(inputs: Inputs) -> Forecasts:
    rows = load_model.build_rows(inputs)
    return to_forecasts(predict_months(rows, pd.Period("2023-03", "M"), AUGUST))


def _change_everything_from(day: pd.Timestamp, inputs: Inputs) -> Inputs:
    load = inputs.load.copy()
    load.loc[day:] = np.random.default_rng(1).uniform(20_000, 120_000, load.loc[day:].shape)
    temps = {lead: table.copy() for lead, table in inputs.temps.items()}
    temps[0].loc[day:] = -40.0
    for lead in load_model.LEADS:
        # On the evening before `day`, a forecast made k days ahead exists for days up to `day` + k - 1.
        temps[lead].loc[day + lead * ONE_DAY :] = 55.0
    return Inputs(load, temps)


@pytest.fixture(scope="module")
def august(grid: Inputs) -> pd.DataFrame:
    return backtest.replay(_forecast(grid), grid.load, AUGUST, AUGUST)


def test_calls_do_not_depend_on_anything_later(grid: Inputs, august: pd.DataFrame) -> None:
    undecided = august[august["chance"].between(0.1, 0.9)]
    assert len(undecided), "a day whose chance is 0 or 1 anyway would prove nothing"
    day = pd.Timestamp(undecided.index[-1])
    changed = _change_everything_from(day, grid)

    after = backtest.replay(_forecast(changed), changed.load, AUGUST, AUGUST)

    decided = ["chance", "forecast_peak", "month_high", "window_start"]
    pd.testing.assert_frame_equal(august.loc[:day, decided], after.loc[:day, decided])


def test_outlook_ends_the_evening_before() -> None:
    days = pd.date_range("2023-07-25", "2023-08-31")
    peaks = pd.Series(np.arange(len(days), dtype=float), index=days)
    forecasts = Forecasts(pd.DataFrame(), pd.DataFrame({lead: peaks for lead in load_model.LEADS}))
    day = pd.Timestamp("2023-08-10")
    outlook = build_outlook(forecasts, peaks, day)
    assert outlook.month_high == peaks[day - ONE_DAY]
    assert outlook.week_average == peaks[day - 7 * ONE_DAY : day - ONE_DAY].mean()


def test_forecasts_published_after_the_call_are_replaced_by_older_ones() -> None:
    hours = pd.date_range("2023-08-01 05:00", periods=24, freq="h", tz="UTC")
    by_age = pd.DataFrame({age: float(age) for age in range(8)}, index=hours)
    temps = store.build_inputs(pd.Series(1.0, index=hours), by_age).temps
    assert {lead: temps[lead].iloc[0].tolist() for lead in load_model.LEADS} == {
        lead: [float(lead)] * 13 + [lead + 1.0] * 11 for lead in load_model.LEADS
    }
