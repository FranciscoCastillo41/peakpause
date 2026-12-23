import pandas as pd

from peakcall.score import score_month


def test_the_ercot_rule_is_scored_on_its_own_window() -> None:
    days = pd.date_range("2027-02-01", "2027-02-28")
    load = pd.DataFrame(50_000.0, index=days, columns=range(24))
    load.loc[pd.Timestamp("2027-02-10"), 7] = 70_000.0
    call = {
        "day": "2027-02-10",
        "window_start": 17,
        "ercot_window_start": 7,
        "window_hours": 2,
        "peak_value_per_mw": 6000.0,
        "sites": {
            "middle": {"pause_cost_per_mwh": 100, "pause": {"forecast": True, "ercot_rule": True}},
        },
    }
    methods = score_month([call], load, pd.Period("2027-02", "M"), "middle")["methods"]
    assert methods["forecast"]["net_dollars_per_mw"] == -200
    assert methods["ercot_rule"]["net_dollars_per_mw"] == 5800
