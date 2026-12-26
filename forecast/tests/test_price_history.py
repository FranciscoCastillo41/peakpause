import json
from pathlib import Path

import pandas as pd
import pytest

from peakcall import price_history, sources

HEADERS = [
    *("Delivery Date", "Delivery Hour", "Delivery Interval", "Repeated Hour Flag"),
    *("Settlement Point Name", "Settlement Point Type", "Settlement Point Price"),
]


def _write_workbook(path: Path, quarters: list[tuple[str, int, int, str]]) -> None:
    rows = [
        [*quarter, point, kind, price + number]
        for number, quarter in enumerate(quarters)
        for point in sources.PRICE_ZONES.values()
        for kind, price in (("LZ", 20), ("LZEW", 900))
    ]
    pd.DataFrame(rows, columns=pd.Index(HEADERS)).to_excel(path, index=False)


def test_a_price_is_dated_when_its_quarter_hour_ended(tmp_path: Path) -> None:
    workbook = tmp_path / "2026.xlsx"
    _write_workbook(workbook, [("08/01/2026", 17, 4, "N"), ("08/01/2026", 18, 1, "N")])
    prices = sources.read_yearly_prices(workbook)
    assert prices["west"].to_dict() == {
        pd.Timestamp("2026-08-01T17:00-05:00"): 20,
        pd.Timestamp("2026-08-01T17:15-05:00"): 21,
    }


def test_the_repeated_autumn_hour_is_an_hour_of_its_own(tmp_path: Path) -> None:
    workbook = tmp_path / "2026.xlsx"
    twice = [("11/01/2026", 2, quarter, flag) for flag in "NY" for quarter in (1, 2, 3, 4)]
    _write_workbook(workbook, twice)
    assert sources.read_yearly_prices(workbook)["north"].tolist() == list(range(20, 28))


def test_a_missing_quarter_hour_is_refused(tmp_path: Path) -> None:
    workbook = tmp_path / "2026.xlsx"
    _write_workbook(workbook, [("08/01/2026", 1, 1, "N"), ("08/01/2026", 1, 3, "N")])
    with pytest.raises(ValueError, match="missing or repeated"):
        sources.read_yearly_prices(workbook)


def test_the_call_and_the_peak_land_on_their_own_quarter_hours(tmp_path: Path) -> None:
    record = tmp_path / "record.json"
    evenings = {"date": ["2026-08-01", "2026-08-02"], "chance": [0.5, 0.0], "window_start": [16, 16]}
    record.write_text(json.dumps(evenings | {"highest_hour": [17, 17], "peak_mw": [90, 80]}))
    ends = pd.date_range("2026-08-01T00:15-05:00", periods=3 * 96, freq="15min").tz_convert("UTC")
    target = tmp_path / "quarter_hours.csv"

    price_history.write(pd.DataFrame({"west": 20.0}, index=ends), record, target, peak_value_per_mw=6000)

    assert "2026-08-01T22:15:00Z,2026-08-01,20.00,1,1,1,1500.00" in target.read_text().splitlines()
    table = pd.read_csv(target, index_col="ends_at", parse_dates=True).tz_convert("America/Chicago")
    off = table.index[table["costly"] == 1]
    assert (off[0], off[-1], len(off)) == (
        pd.Timestamp("2026-08-01T16:15-05:00"),
        pd.Timestamp("2026-08-01T18:00-05:00"),
        8,
    )
    assert table["peak_value"].sum() == 6000
    assert table.index[table["peak_value"] > 0][0] == pd.Timestamp("2026-08-01T17:15-05:00")
    assert table["cheap"].isna().sum() == 96
