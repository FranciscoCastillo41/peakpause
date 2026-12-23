from typing import Any

import pandas as pd
import pytest

from peakcall.tables import ZONE
from peakcall.watch import NeedsAttentionError, check_call_is_out, check_for_drift

NOW = pd.Timestamp("2027-02-20 21:17", tz=ZONE)
ACTUAL = pd.Series(50_000.0, index=pd.date_range("2027-02-01", periods=20))


def _calls(forecast: float, count: int) -> list[dict[str, Any]]:
    days = pd.date_range("2027-02-01", periods=count)
    return [{"day": f"{day:%Y-%m-%d}", "forecast_peak_mw": forecast} for day in days]


def test_notices_a_missing_call() -> None:
    check_call_is_out(_calls(50_000, count=21), NOW)
    check_call_is_out(_calls(50_000, count=21), NOW + pd.Timedelta(hours=4))
    for calls in ([], _calls(50_000, count=20)):
        with pytest.raises(NeedsAttentionError, match="2027-02-21"):
            check_call_is_out(calls, NOW)


def test_notices_drift_once_there_are_enough_calls() -> None:
    check_for_drift(_calls(52_000, count=21), ACTUAL)
    check_for_drift(_calls(55_000, count=13), ACTUAL)
    with pytest.raises(NeedsAttentionError, match=r"last 20 forecasts were off by 10\.0%"):
        check_for_drift(_calls(55_000, count=21), ACTUAL)
