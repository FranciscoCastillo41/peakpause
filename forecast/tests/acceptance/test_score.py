"""Dollars, worked out by hand for one short month."""

from typing import Any

import pandas as pd
import pytest

from peakcall import score

FEBRUARY = pd.Period("2027-02", "M")


def _load() -> pd.DataFrame:
    days = pd.date_range("2027-02-01", "2027-02-28")
    load = pd.DataFrame(50_000.0, index=days, columns=range(24))
    load.loc[pd.Timestamp("2027-02-10"), 7] = 70_000.0
    return load


def _entry(day: int, start: int, **pause: bool) -> dict[str, Any]:
    decided = {"forecast": False, "ercot_forecast": False, "simple_rule": False} | pause
    site = {"pause_cost_per_mwh": 100, "pause": decided}
    call = {"day": f"2027-02-{day:02d}", "window_start": start, "peak_value_per_mw": 6000.0}
    return {"call": call | {"sites": {"middle": site}}}


def test_dollars_by_hand() -> None:
    entries = [
        _entry(9, 7, forecast=True, simple_rule=True),
        _entry(10, 6, forecast=True),
        _entry(11, 7, simple_rule=True),
    ]
    result = score.month(entries, _load(), FEBRUARY, "middle")
    methods = result["methods"]
    # Two pauses of two hours at $100, and the peak at 7:00 is inside 6:00 to 8:00.
    assert methods["forecast"] == {"caught": True, "pauses": 2, "net_dollars_per_mw": 5600.0}
    assert methods["simple_rule"] == {"caught": False, "pauses": 2, "net_dollars_per_mw": -400.0}
    assert methods["never_pause"] == {"caught": False, "pauses": 0, "net_dollars_per_mw": 0.0}
    assert (result["peak_day"], result["peak_hour"], result["days_without_call"]) == ("2027-02-10", 7, 25)


@pytest.mark.parametrize(("start", "caught"), [(5, False), (6, True), (7, True), (8, False)])
def test_the_window_covers_two_hours(start: int, caught: bool) -> None:
    result = score.month([_entry(10, start, forecast=True)], _load(), FEBRUARY, "middle")
    assert result["methods"]["forecast"]["caught"] is caught


def test_an_unfinished_month_is_not_scored() -> None:
    with pytest.raises(ValueError, match="not finished"):
        score.month([], _load().iloc[:-1], FEBRUARY, "middle")
