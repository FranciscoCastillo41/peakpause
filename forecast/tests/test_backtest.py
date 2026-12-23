import pandas as pd

from peakcall import backtest


def test_dollars_per_year_by_hand() -> None:
    days = pd.DataFrame(
        {
            "chance": [0.0, 0.5, 0.5, 0.0],
            "forecast_peak": [50.0, 70.0, 70.0, 60.0],
            "month_high": [60.0, 60.0, 70.0, 70.0],
            "is_peak": [False, True, False, False],
            "in_window": [False, True, False, False],
            "forecast_error": [0.02, -0.02, 0.0, 0.0],
        },
        index=pd.date_range("2027-02-02", periods=4),
    )
    report = backtest.summarise(days, peak_value_per_mw=6000)
    ours, rule = [row for row in report["policies"] if row["pause_cost_per_mwh"] == 100]
    # One month: two pauses cost $400 and catch a $6,000 peak. A year is twelve of those.
    assert (ours["peaks_caught"], ours["hours_paused_per_year"]) == (1, 48)
    assert ours["net_dollars_per_mw_year"] == 12 * 5600
    # A stricter rule skips the second day, which would have been a wasted pause.
    assert rule["method"] == "simple rule at 102%"
    assert rule["net_dollars_per_mw_year"] == 12 * 5800
    assert report["day_ahead_peak_error"] == 0.01
