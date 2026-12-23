import numpy as np
import pandas as pd
from numpy.typing import NDArray

ZONE = "America/Chicago"
ONE_DAY = pd.Timedelta(days=1)

type Floats = NDArray[np.float64]


def day_by_hour(hourly: pd.Series) -> pd.DataFrame:
    """One row per Central-time day. The repeated autumn hour is averaged, the skipped spring hour filled."""
    local = pd.DatetimeIndex(hourly.index).tz_convert(ZONE)
    frame = pd.DataFrame(
        {"value": hourly.to_numpy(), "day": local.normalize().tz_localize(None), "hour": local.hour}
    )
    table = frame.pivot_table(index="day", columns="hour", values="value", aggfunc="mean")
    filled = table.reindex(columns=range(24)).interpolate(axis=1, limit=1, limit_area="inside")
    # A day with a longer gap is emptied whole, because its highest hour may be one of the missing ones.
    return filled.dropna().asfreq("D")


def on_day(hourly: pd.Series, day: pd.Timestamp) -> pd.Series:
    local = pd.DatetimeIndex(hourly.index).tz_convert(ZONE).tz_localize(None)
    return hourly[local.normalize() == day]


def values_on(table: pd.DataFrame, day: pd.Timestamp) -> Floats:
    return table.loc[[day]].to_numpy(dtype=np.float64)[0]


def daily_peak(load: pd.DataFrame) -> pd.Series:
    # Not skipping empty hours keeps a day with missing demand from looking like a quiet one.
    return load.max(axis=1, skipna=False)
