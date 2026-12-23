"""A replayed call may not change when the future changes."""

import numpy as np
import pandas as pd

from peakcall import backtest, load_model
from peakcall.backtest import Forecasts
from peakcall.load_model import Inputs

DAY = pd.Timestamp("2023-08-14")


def _replay_through(inputs: Inputs) -> tuple[Forecasts, pd.DataFrame]:
    rows = load_model.all_features(inputs)
    predictions = backtest.predict_months(rows, pd.Period("2023-03", "M"), pd.Period("2023-08", "M"))
    forecasts = backtest.as_forecasts(predictions)
    return forecasts, backtest.replay(forecasts, inputs.load, "2023-08", "2023-08")


def test_calls_do_not_depend_on_anything_later(grid: Inputs) -> None:
    load = grid.load.copy()
    load.loc[DAY:] = np.random.default_rng(1).uniform(20_000, 120_000, load.loc[DAY:].shape)
    temps = {lead: table.copy() for lead, table in grid.temps.items()}
    # What the weather turned out to be, from the day itself on.
    temps[0].loc[DAY:] = -40.0
    # Forecasts issued after the evening before DAY: k-day-ahead forecasts for days from DAY + k on.
    for lead in load_model.LEADS:
        temps[lead].loc[DAY + pd.Timedelta(days=lead) :] = 55.0

    before, before_days = _replay_through(grid)
    after, after_days = _replay_through(Inputs(load, temps))

    decided = ["chance", "rule", "window_start"]
    pd.testing.assert_frame_equal(before_days.loc[:DAY, decided], after_days.loc[:DAY, decided])
    pd.testing.assert_frame_equal(before.hourly.loc[:DAY], after.hourly.loc[:DAY])
    # The test would prove nothing if the changes had not reached the model at all.
    assert not before_days.loc[DAY:, "chance"].iloc[1:].equals(after_days.loc[DAY:, "chance"].iloc[1:])
