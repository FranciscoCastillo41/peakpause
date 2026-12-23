"""Score logged calls against what the grid did, in dollars per MW."""

from collections.abc import Sequence
from typing import Any

import numpy as np
import pandas as pd

from peakcall.policy import WINDOW_HOURS
from peakcall.tables import values_on

METHODS = ("forecast", "ercot_forecast", "simple_rule", "never_pause")


def month(
    entries: Sequence[dict[str, Any]], load: pd.DataFrame, period: pd.Period, site: str
) -> dict[str, Any]:
    """Score one finished month for one reference site.

    Days without a call are counted and reported. If the peak fell on one of them, every method
    missed it, because nobody was told to pause.
    """
    days = pd.date_range(period.start_time, periods=period.days_in_month)
    demand = load.reindex(days)
    if demand.max(axis=1).isna().any():
        raise ValueError(f"{period} is not finished, or demand is missing for part of it")
    peak_day = days[int(np.argmax(demand.max(axis=1)))]
    peak_hour = int(np.argmax(values_on(demand, peak_day)))
    calls = {c["day"]: c for c in (e["call"] for e in entries) if pd.Period(c["day"], "M") == period}
    totals = {method: {"caught": False, "pauses": 0, "net_dollars_per_mw": 0.0} for method in METHODS}
    for day, call in calls.items():
        terms = call["sites"][site]
        holds_peak = pd.Timestamp(day) == peak_day and 0 <= peak_hour - call["window_start"] < WINDOW_HOURS
        for method in METHODS:
            if method == "never_pause" or not terms["pause"][method]:
                continue
            total = totals[method]
            total["pauses"] += 1
            total["net_dollars_per_mw"] -= WINDOW_HOURS * terms["pause_cost_per_mwh"]
            if holds_peak:
                total["caught"] = True
                total["net_dollars_per_mw"] += call["peak_value_per_mw"]
    return {
        "month": str(period),
        "site": site,
        "peak_day": f"{peak_day:%Y-%m-%d}",
        "peak_hour": peak_hour,
        "days_without_call": period.days_in_month - len(calls),
        "methods": totals,
    }
