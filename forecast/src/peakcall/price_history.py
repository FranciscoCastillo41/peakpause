"""One row per quarter hour for the agent's replay: the settled prices and what the evening call said."""

import json
from pathlib import Path

import pandas as pd

from peakcall.live import REFERENCE_SITES
from peakcall.policy import WINDOW_HOURS, Site, should_pause
from peakcall.sources import QUARTER_HOUR
from peakcall.tables import ZONE

QUARTERS_IN_AN_HOUR = 4


def write(prices: pd.DataFrame, record: Path, target: Path, peak_value_per_mw: float) -> None:
    ends = pd.DatetimeIndex(prices.index)
    calls = _calls_by_quarter(ends, _read_evenings(record), peak_value_per_mw)
    table = prices.join(calls)
    table.insert(0, "day", _starts(ends).strftime("%Y-%m-%d"))
    target.parent.mkdir(parents=True, exist_ok=True)
    table.to_csv(target, index_label="ends_at", date_format="%Y-%m-%dT%H:%M:%SZ", float_format="%.2f")


def _starts(ends: pd.DatetimeIndex) -> pd.DatetimeIndex:
    return (ends - QUARTER_HOUR).tz_convert(ZONE)


def _read_evenings(record: Path) -> pd.DataFrame:
    columns = json.loads(record.read_text(encoding="utf-8"))
    evenings = pd.DataFrame(columns, index=pd.to_datetime(columns["date"]))
    month = pd.DatetimeIndex(evenings.index).to_period("M")
    is_peak = evenings["peak_mw"] == evenings.groupby(month)["peak_mw"].transform("max")
    return evenings.assign(is_peak=is_peak)


def _calls_by_quarter(ends: pd.DatetimeIndex, evenings: pd.DataFrame, peak_value: float) -> pd.DataFrame:
    """Days without a replayed evening stay empty, so they count neither for nor against the call."""
    starts = _starts(ends)
    hour = pd.Series(starts.hour, index=ends)
    decisions = {
        name: [
            should_pause(chance, Site(peak_value, site.pause_cost_per_mwh)) for chance in evenings["chance"]
        ]
        for name, site in REFERENCE_SITES.items()
    }
    evening = evenings.assign(**decisions).reindex(starts.tz_localize(None).normalize()).set_index(ends)
    in_window = hour.between(evening["window_start"], evening["window_start"] + WINDOW_HOURS - 1)
    is_peak_hour = evening["is_peak"].eq(True) & (hour == evening["highest_hour"])
    pauses = {name: in_window & evening[name].eq(True) for name in REFERENCE_SITES}
    peak_value_per_quarter = is_peak_hour * peak_value / QUARTERS_IN_AN_HOUR
    quarters = pd.DataFrame(pauses).astype("Int64").assign(peak_value=peak_value_per_quarter)
    return quarters.where(evening["chance"].notna())
