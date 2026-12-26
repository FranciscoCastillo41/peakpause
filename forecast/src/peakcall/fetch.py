import io
import json
import logging
import re
import time
import zipfile
from pathlib import Path

import pandas as pd
import requests

from peakcall.sources import CITIES, TEMPERATURE_BY_AGE, NotPublishedError, keep_ercot_day_ahead
from peakcall.tables import ZONE

LOAD_PAGE = "https://www.ercot.com/gridinfo/load/load_hist"
REPORT_LIST = "https://www.ercot.com/misapp/servlets/IceDocListJsonWS"
REPORT_FILE = "https://www.ercot.com/misdownload/servlets/mirDownload"
DAILY_ACTUALS, HOURLY_ACTUALS, SEVEN_DAY_FORECAST = 13101, 13499, 14837
YEARLY_PRICES = 13061
FIRST_PRICE_YEAR = 2020
FIRST_LOAD_YEAR = 2019

WEATHER = "https://previous-runs-api.open-meteo.com/v1/forecast"
# Open-Meteo's default blends models by date and by days ahead, so live calls would see a different
# source than the backtest. This is the only single model archived since 2021.
WEATHER_MODEL = "gfs_global"
FIRST_WEATHER_MONTH = "2021-01"
FORECAST_HORIZON = pd.Timedelta(days=9)
ARCHIVE_DELAY = pd.Timedelta(days=5)

# EIA archives the forecast that ERCOT published at 14:30 the day before. Its values match that report
# and no other, so live calls have to read the same one.
EIA_FILE = "https://www.eia.gov/electricity/gridmonitor/sixMonthFiles/EIA930_BALANCE_{year}_{half}.csv"
FIRST_EIA_YEAR = 2021
AFTERNOON_REPORT = "14:30"
# ERCOT lists a week of reports, so the running EIA file may lag by a few days.
EIA_REFRESH = pd.Timedelta(days=3)

TRIES = 8
MAX_BYTES = 50_000_000

log = logging.getLogger(__name__)


def fetch_all(folder: Path) -> None:
    now = pd.Timestamp.now(ZONE)
    fetch_yearly_load(folder, now)
    fetch_daily_actuals(folder)
    fetch_weather(folder, now)
    fetch_ercot_day_ahead(folder, now)
    fetch_latest_reports(folder)


def fetch_yearly_load(folder: Path, now: pd.Timestamp) -> None:
    page = _download(LOAD_PAGE).decode("utf-8", "replace")
    for year in range(FIRST_LOAD_YEAR, now.year + 1):
        target = folder / f"Native_Load_{year}.xlsx"
        still_updated = year >= now.year - 1
        if target.exists() and not still_updated:
            continue
        link = re.search(rf"https://www\.ercot\.com/files/docs/[\d/]+/Native_Load_{year}\.zip", page)
        if link is None:
            log.warning("no yearly file for %d yet, the daily reports have to cover it", year)
            continue
        _save(target, _unzip_single(_download(link[0]), ".xlsx"))


def fetch_daily_actuals(folder: Path) -> None:
    for published, document in _list_reports(DAILY_ACTUALS):
        target = folder / "daily" / f"{published[:19].replace(':', '')}.csv"
        if not target.exists():
            _save(target, _download_report(document))


def fetch_latest_reports(folder: Path) -> None:
    for name, report in (("today.csv", HOURLY_ACTUALS), ("ercot_forecast.csv", SEVEN_DAY_FORECAST)):
        _, newest = _list_reports(report)[0]
        _save(folder / name, _download_report(newest))


def fetch_yearly_prices(folder: Path) -> None:
    """ERCOT replaces the running year's workbook every few days, so that one is always downloaded again."""
    for document in _list_documents(YEARLY_PRICES):
        year = int(document["FriendlyName"].rpartition("_")[2])
        target = folder / "prices" / f"{year}.xlsx"
        is_finished = target.exists() and _is_complete(target, pd.Period(str(year), "Y"))
        if year >= FIRST_PRICE_YEAR and not is_finished:
            archive = _download(REPORT_FILE, {"doclookupId": document["DocID"]})
            _save(target, _unzip_single(archive, ".xlsx"))


def fetch_ercot_day_ahead(folder: Path, now: pd.Timestamp) -> None:
    halves = pd.period_range(f"{FIRST_EIA_YEAR}-01", now.tz_localize(None), freq="6M")
    for half in halves:
        target = folder / "ercot_day_ahead" / f"{half}.csv"
        try:
            _fetch_eia_half(target, half, now)
        except (requests.RequestException, NotPublishedError) as error:
            # A new half-year's file starts late, and an older copy only lacks its last few days.
            if half != halves[-1] and not target.exists():
                raise
            log.warning("no new EIA file for the half-year from %s: %s", half, type(error).__name__)
    for published, document in _list_reports(SEVEN_DAY_FORECAST):
        target = folder / "ercot_afternoon" / f"{published[:10]}.csv"
        if published[11:16] == AFTERNOON_REPORT and not target.exists():
            _save(target, _download_report(document))


def _fetch_eia_half(target: Path, half: pd.Period, now: pd.Timestamp) -> None:
    if _is_complete(target, half) or _is_fresh(target, now):
        return
    url = EIA_FILE.format(year=half.year, half="Jan_Jun" if half.month == 1 else "Jul_Dec")
    _save(target, keep_ercot_day_ahead(_download(url).decode("utf-8-sig")).encode())


def _is_fresh(file: Path, now: pd.Timestamp) -> bool:
    return file.exists() and pd.Timestamp(file.stat().st_mtime, unit="s", tz="UTC") > now - EIA_REFRESH


def fetch_weather(folder: Path, now: pd.Timestamp) -> None:
    today = now.tz_convert("UTC").tz_localize(None).normalize()
    this_month = today.to_period("M")
    for month in pd.period_range(FIRST_WEATHER_MONTH, this_month, freq="M"):
        end = today + FORECAST_HORIZON if month == this_month else month.end_time
        target = folder / "weather" / f"{month}.json"
        if not _is_complete(target, month):
            _save(target, _download(WEATHER, _weather_query(month.start_time, end)))


def _is_complete(file: Path, period: pd.Period) -> bool:
    # A copy saved before the period was archived has holes in it.
    archived = period.end_time + ARCHIVE_DELAY
    return file.exists() and pd.Timestamp(file.stat().st_mtime, unit="s") > archived


def _weather_query(start: pd.Timestamp, end: pd.Timestamp) -> dict[str, str]:
    return {
        "latitude": ",".join(str(city.latitude) for city in CITIES.values()),
        "longitude": ",".join(str(city.longitude) for city in CITIES.values()),
        "hourly": ",".join(TEMPERATURE_BY_AGE.values()),
        "models": WEATHER_MODEL,
        "start_date": f"{start:%Y-%m-%d}",
        "end_date": f"{end:%Y-%m-%d}",
        "timezone": "GMT",
    }


def _list_documents(report: int) -> list[dict[str, str]]:
    listing = json.loads(_download(REPORT_LIST, {"reportTypeId": str(report)}))
    return [item["Document"] for item in listing["ListDocsByRptTypeRes"]["DocumentList"]]


def _list_reports(report: int) -> list[tuple[str, str]]:
    documents = _list_documents(report)
    csv_files = [(d["PublishDate"], d["DocID"]) for d in documents if d["FriendlyName"].endswith("_csv")]
    if not csv_files:
        raise ValueError(f"ERCOT lists no files for report {report}")
    return sorted(csv_files, reverse=True)


def _download_report(document: str) -> bytes:
    return _unzip_single(_download(REPORT_FILE, {"doclookupId": document}), ".csv")


def _download(url: str, params: dict[str, str] | None = None) -> bytes:
    for attempt in range(1, TRIES + 1):
        try:
            response = requests.get(url, params=params, timeout=(8, 15))
            response.raise_for_status()
        except requests.RequestException as error:
            if attempt == TRIES:
                raise
            log.warning("try %d of %d failed for %s: %s", attempt, TRIES, url, type(error).__name__)
            time.sleep(min(2.0**attempt, 30))
        else:
            return response.content
    raise AssertionError("unreachable")


def _unzip_single(archive: bytes, suffix: str) -> bytes:
    with zipfile.ZipFile(io.BytesIO(archive)) as file:
        members = [m for m in file.infolist() if m.filename.endswith(suffix)]
        if len(members) != 1 or members[0].file_size > MAX_BYTES:
            raise ValueError(f"expected one {suffix} file under {MAX_BYTES} bytes, found {len(members)}")
        return file.read(members[0])


def _save(path: Path, content: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_suffix(path.suffix + ".partial")
    partial.write_bytes(content)
    partial.replace(path)
