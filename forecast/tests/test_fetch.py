import io
import json
import os
import zipfile
from pathlib import Path

import pandas as pd
import pytest
import requests

from peakcall import fetch

NOW = pd.Timestamp("2021-02-20 19:00", tz="America/Chicago")


def _zip(files: dict[str, str]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name, text in files.items():
            archive.writestr(name, text)
    return buffer.getvalue()


@pytest.fixture
def web(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, str]]:
    """Answers every download from memory and records what was asked for."""
    documents = [
        {"PublishDate": f"2027-01-06T{time}-06:00", "DocID": time[:2], "FriendlyName": "LOAD_csv"}
        for time in ("05:50:00", "09:10:00")
    ]
    listing = json.dumps({"ListDocsByRptTypeRes": {"DocumentList": [{"Document": d} for d in documents]}})
    asked: list[dict[str, str]] = []

    def answer(url: str, params: dict[str, str] | None = None) -> bytes:
        asked.append(params or {})
        if url == fetch.REPORT_LIST:
            return listing.encode()
        return _zip({"report.csv": asked[-1]["doclookupId"]}) if url == fetch.REPORT_FILE else b"{}"

    monkeypatch.setattr(fetch, "_download", answer)
    return asked


def test_two_reports_published_on_one_day_are_both_kept(web: list[dict[str, str]], tmp_path: Path) -> None:
    fetch.fetch_daily_actuals(tmp_path)
    assert sorted(p.read_text() for p in (tmp_path / "daily").iterdir()) == ["05", "09"]
    before = len(web)
    fetch.fetch_daily_actuals(tmp_path)
    assert len(web) == before + 1, "only the listing should be asked for again"


def test_latest_means_the_newest_report(web: list[dict[str, str]], tmp_path: Path) -> None:
    fetch.fetch_latest_reports(tmp_path)
    assert (tmp_path / "today.csv").read_text() == "09"


def test_weather_always_names_one_model(web: list[dict[str, str]], tmp_path: Path) -> None:
    fetch.fetch_weather(tmp_path, NOW)
    assert {query["models"] for query in web} == {"gfs_global"}
    assert max(query["end_date"] for query in web) == "2021-03-02"


def test_a_month_saved_while_it_was_running_is_fetched_again(
    web: list[dict[str, str]], tmp_path: Path
) -> None:
    fetch.fetch_weather(tmp_path, NOW)
    early = pd.Timestamp("2021-01-20").timestamp()
    os.utime(tmp_path / "weather" / "2021-01.json", (early, early))
    web.clear()
    fetch.fetch_weather(tmp_path, NOW)
    assert [query["start_date"] for query in web] == ["2021-01-01"]


def test_an_unexpected_archive_is_refused(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    link = "https://www.ercot.com/files/docs/2021/01/12/Native_Load_2021.zip"
    answers = {fetch.LOAD_PAGE: link.encode(), link: _zip({"a.xlsx": "", "b.xlsx": ""})}
    monkeypatch.setattr(fetch, "FIRST_LOAD_YEAR", 2021)
    monkeypatch.setattr(fetch, "_download", answers.__getitem__)
    with pytest.raises(ValueError, match=r"expected one \.xlsx"):
        fetch.fetch_yearly_load(tmp_path, NOW)


def _answer_listing(monkeypatch: pytest.MonkeyPatch, reports: list[tuple[str, str]]) -> None:
    def answer(_report: int) -> list[tuple[str, str]]:
        return reports

    monkeypatch.setattr(fetch, "_list_reports", answer)


def _find_everything(_target: Path, _half: pd.Period, _now: pd.Timestamp) -> None:
    pass


def test_only_ercots_afternoon_report_is_kept(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    reports = [(f"2027-01-06T{time}:00-06:00", time) for time in ("15:30", "14:30", "13:30")]
    _answer_listing(monkeypatch, reports)
    monkeypatch.setattr(fetch, "_download_report", str.encode)
    monkeypatch.setattr(fetch, "_fetch_eia_half", _find_everything)
    fetch.fetch_ercot_day_ahead(tmp_path, NOW)
    kept = {path.name: path.read_text() for path in (tmp_path / "ercot_afternoon").iterdir()}
    assert kept == {"2027-01-06.csv": "14:30"}


def test_only_the_newest_archive_file_may_be_missing(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    def fail_for(*halves: str) -> None:
        def fetch_half(_target: Path, half: pd.Period, _now: pd.Timestamp) -> None:
            if str(half) in halves:
                raise requests.ConnectionError

        monkeypatch.setattr(fetch, "_fetch_eia_half", fetch_half)

    _answer_listing(monkeypatch, [])
    new_year = pd.Timestamp("2022-01-01 19:00", tz="America/Chicago")
    fail_for("2022-01")
    fetch.fetch_ercot_day_ahead(tmp_path, new_year)
    fail_for("2021-07")
    with pytest.raises(requests.ConnectionError):
        fetch.fetch_ercot_day_ahead(tmp_path, new_year)

    older_copy = tmp_path / "ercot_day_ahead" / "2021-07.csv"
    older_copy.parent.mkdir(parents=True)
    older_copy.touch()
    fetch.fetch_ercot_day_ahead(tmp_path, new_year)
