from collections.abc import Sequence
from typing import Any

import numpy as np
import pandas as pd

from peakcall.policy import window_covers
from peakcall.tables import values_on

WINDOW_FIELDS = {"ercot_rule": "ercot_window_start"}


def score_month(
    calls: Sequence[dict[str, Any]], load: pd.DataFrame, month: pd.Period, site: str
) -> dict[str, Any]:
    """Dollars per MW for each method. Never pausing always scores zero, so it is not listed."""
    peak_day, peak_hour = _find_peak(load, month)
    in_month = [call for call in calls if pd.Period(call["day"], "M") == month]
    methods = in_month[0]["sites"][site]["pause"] if in_month else ()
    return {
        "month": str(month),
        "site": site,
        "peak_day": f"{peak_day:%Y-%m-%d}",
        "peak_hour": peak_hour,
        # A peak on a day without a call counts as missed, because nobody was told to pause.
        "days_without_call": month.days_in_month - len(in_month),
        "methods": {m: _score_method(in_month, peak_day, peak_hour, site, m) for m in methods},
    }


def _find_peak(load: pd.DataFrame, month: pd.Period) -> tuple[pd.Timestamp, int]:
    days = pd.date_range(month.start_time, periods=month.days_in_month)
    demand = load.reindex(days)
    if demand.isna().any(axis=None):
        raise ValueError(f"demand is missing for part of {month}, so its peak is not certain")
    day = days[int(np.argmax(demand.max(axis=1)))]
    return day, int(np.argmax(values_on(demand, day)))


def _score_method(
    calls: Sequence[dict[str, Any]], peak_day: pd.Timestamp, peak_hour: int, site: str, method: str
) -> dict[str, Any]:
    pauses = [call for call in calls if call["sites"][site]["pause"][method]]
    caught = [call for call in pauses if _covers(call, peak_day, peak_hour, method)]
    saved = sum(call["peak_value_per_mw"] for call in caught)
    spent = sum(call["window_hours"] * call["sites"][site]["pause_cost_per_mwh"] for call in pauses)
    return {"caught": bool(caught), "pauses": len(pauses), "net_dollars_per_mw": saved - spent}


def _covers(call: dict[str, Any], peak_day: pd.Timestamp, peak_hour: int, method: str) -> bool:
    right_day = pd.Timestamp(call["day"]) == peak_day
    start = call[WINDOW_FIELDS.get(method, "window_start")]
    return right_day and window_covers(start, call["window_hours"], peak_hour)
