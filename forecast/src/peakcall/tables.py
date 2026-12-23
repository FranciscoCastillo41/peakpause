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
    # The limit keeps longer gaps empty, so a day with real holes is never used.
    return table.reindex(columns=range(24)).asfreq("D").interpolate(axis=1, limit=1, limit_area="inside")


def values_on(table: pd.DataFrame, day: pd.Timestamp) -> Floats:
    return table.loc[[day]].to_numpy(dtype=np.float64)[0]
