from dataclasses import replace

import pandas as pd
import pytest

from peakcall import backtest, load_model
from peakcall.forecasts import predict_months
from peakcall.load_model import Inputs
from peakcall.tables import ONE_DAY


def test_dollars_per_year_by_hand() -> None:
    days = pd.DataFrame(
        {
            "chance": [0.0, 0.5, 0.5, 0.0],
            "forecast_peak": [50.0, 70.0, 70.0, 60.0],
            "month_high": [60.0, 60.0, 70.0, 70.0],
            "is_peak": [False, True, False, False],
            "in_window": [False, True, False, False],
            "actual_peak": [50.0, 70.0, 70.0, 60.0],
            "ercot_peak": [50.0, 77.0, 60.0, 60.0],
            "ercot_in_window": [False, True, False, False],
        },
        index=pd.date_range("2027-02-02", periods=4),
    )
    report = backtest.summarise(days, peak_value_per_mw=6000)
    ours, rule, ercot_rule = [row for row in report["policies"] if row["pause_cost_per_mwh"] == 100]
    # One month: two pauses cost $400 and catch a $6,000 peak. A year is twelve of those.
    assert (ours["peaks_caught"], ours["hours_paused_per_year"]) == (1, 48)
    assert ours["net_dollars_per_mw_year"] == 12 * 5600
    # A stricter rule skips the second day, which would have been a wasted pause.
    assert rule["method"] == "simple rule at 101% from day 1"
    assert rule["net_dollars_per_mw_year"] == 12 * 5800
    # ERCOT's forecast singles out the peak day alone.
    assert ercot_rule["peaks_caught"] == 1
    assert ercot_rule["net_dollars_per_mw_year"] == 12 * 5800
    lead = next(row for row in report["lead_over_ercot_rule"] if row["pause_cost_per_mwh"] == 100)
    assert lead["net_dollars_per_mw_year"] == ours["net_dollars_per_mw_year"] - 12 * 5800
    assert lead["range_90"] == [-2400, -2400], "one month can only be drawn again"
    assert report["day_ahead_peak_error"] == 0
    assert report["ercot_day_ahead_peak_error"] == pytest.approx((0.1 + 10 / 70) / 4, abs=1e-4)


def test_ercot_window_starts_at_its_highest_hour_and_gaps_never_pause() -> None:
    index = pd.date_range("2027-02-01", periods=3)
    days = pd.DataFrame({"is_peak": True, "highest_hour": [8, 9, 0]}, index=index)
    ercot = pd.DataFrame(50.0, index=index[:2], columns=range(24))
    ercot[7] = 60.0
    found = backtest.add_ercot_forecast(days, ercot)
    assert found["ercot_in_window"].tolist()[:2] == [True, False]
    assert found["ercot_peak"].isna().tolist() == [False, False, True]
    assert not (found["ercot_peak"] >= 0).iloc[2]


def test_ercots_forecast_of_a_later_day_does_not_change_an_earlier_one(grid_with_ercot: Inputs) -> None:
    month = pd.Period("2023-08", "M")
    day = pd.Timestamp("2023-08-15")

    def predict_up_to_day(ercot: pd.DataFrame) -> pd.DataFrame:
        rows = load_model.build_rows(replace(grid_with_ercot, ercot=ercot))
        predictions = predict_months(rows, month, month)
        made_for_tomorrow = predictions["day"] - (predictions["lead"] - 1) * ONE_DAY
        return predictions[made_for_tomorrow <= day].reset_index(drop=True)

    def change_from(first: pd.Timestamp) -> pd.DataFrame:
        changed = grid_with_ercot.ercot.copy()
        changed.loc[first:] = 1.0
        return changed

    expected = predict_up_to_day(grid_with_ercot.ercot)
    pd.testing.assert_frame_equal(expected, predict_up_to_day(change_from(day + ONE_DAY)))
    assert not expected.equals(predict_up_to_day(change_from(day)))
