"""Hourly series as tables with one row per Central-time day and one column per hour."""

import numpy as np
import pandas as pd
from numpy.typing import NDArray

ZONE = "America/Chicago"
HOURS = range(24)

type Floats = NDArray[np.float64]


def by_day(hourly: pd.Series) -> pd.DataFrame:
    """Turn a UTC-indexed hourly series into a day-by-hour table.

    The repeated autumn hour is averaged. The skipped spring hour is left empty.
    """
    local = pd.DatetimeIndex(hourly.index).tz_convert(ZONE)
    frame = pd.DataFrame(
        {"value": hourly.to_numpy(), "day": local.normalize().tz_localize(None), "hour": local.hour}
    )
    table = frame.pivot_table(index="day", columns="hour", values="value", aggfunc="mean")
    return table.reindex(columns=HOURS).asfreq("D")


def fill_skipped_hour(table: pd.DataFrame) -> pd.DataFrame:
    """Fill a single missing hour inside a day. Longer gaps stay empty, so those days are dropped later."""
    return table.interpolate(axis=1, limit=1, limit_area="inside")


def values_on(table: pd.DataFrame, day: pd.Timestamp) -> Floats:
    """The 24 values of one day. Raises KeyError if the day is not there."""
    return table.loc[[day]].to_numpy(dtype=np.float64)[0]
