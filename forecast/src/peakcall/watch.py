from collections.abc import Sequence
from typing import Any

import pandas as pd

from peakcall.live import EARLIEST_HOUR
from peakcall.tables import ONE_DAY, ZONE

CALLS_COMPARED = 30
MIN_CALLS = 14
# About twice day_ahead_peak_error in the backtest report.
MAX_PEAK_ERROR = 0.06


class NeedsAttentionError(Exception):
    pass


def check_call_is_out(calls: Sequence[dict[str, Any]], now: pd.Timestamp) -> None:
    # GitHub can start this late. Until calls open again, the latest one due is still last evening's.
    last_evening = now.tz_convert(ZONE).tz_localize(None) - pd.Timedelta(hours=EARLIEST_HOUR)
    due = f"{last_evening + ONE_DAY:%Y-%m-%d}"
    if not calls or calls[-1]["day"] != due:
        raise NeedsAttentionError(f"no call was published for {due}")


def check_for_drift(calls: Sequence[dict[str, Any]], actual_peak: pd.Series) -> None:
    forecast = pd.Series({pd.Timestamp(call["day"]): float(call["forecast_peak_mw"]) for call in calls})
    error = (forecast / actual_peak.reindex(forecast.index) - 1).abs().dropna().tail(CALLS_COMPARED)
    if len(error) >= MIN_CALLS and error.mean() > MAX_PEAK_ERROR:
        raise NeedsAttentionError(
            f"the last {len(error)} forecasts were off by {error.mean():.1%} on average"
        )
