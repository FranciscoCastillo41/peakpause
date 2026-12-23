"""Download public data into a local folder. Finished months are kept, so later runs are quick."""

import io
import json
import logging
import re
import time
import zipfile
from pathlib import Path

import pandas as pd
import requests

from peakcall.sources import CITIES
from peakcall.tables import ZONE

LOAD_PAGE = "https://www.ercot.com/gridinfo/load/load_hist"
REPORT_LIST = "https://www.ercot.com/misapp/servlets/IceDocListJsonWS"
REPORT_FILE = "https://www.ercot.com/misdownload/servlets/mirDownload"
WEATHER = "https://previous-runs-api.open-meteo.com/v1/forecast"
DAILY_ACTUALS, HOURLY_ACTUALS, SEVEN_DAY_FORECAST = 13101, 13499, 14837
FIRST_LOAD_YEAR = 2019
FIRST_WEATHER_MONTH = "2021-01"
TRIES = 8
MAX_BYTES = 50_000_000

log = logging.getLogger(__name__)


def _get(url: str, params: dict[str, str] | None = None) -> bytes:
    """GET with retries. The weather service often drops or refuses the first few connections."""
    for attempt in range(1, TRIES + 1):
        try:
            response = requests.get(url, params=params, timeout=(10, 60))
            response.raise_for_status()
        except requests.RequestException as error:
            if attempt == TRIES:
                raise
            log.warning("try %d of %d failed for %s: %s", attempt, TRIES, url, type(error).__name__)
            time.sleep(min(2.0**attempt, 30))
        else:
            return response.content
    raise AssertionError("unreachable")


def _only_member(archive: bytes, suffix: str) -> bytes:
    with zipfile.ZipFile(io.BytesIO(archive)) as file:
        members = [m for m in file.infolist() if m.filename.endswith(suffix)]
        if len(members) != 1 or members[0].file_size > MAX_BYTES:
            raise ValueError(
                f"expected one {suffix} file of sane size, found {[m.filename for m in members]}"
            )
        return file.read(members[0])


def _write(path: Path, content: bytes) -> None:
    """Write next to the target and rename, so an interrupted run never leaves half a file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_suffix(path.suffix + ".partial")
    partial.write_bytes(content)
    partial.replace(path)


def _reports(report: int) -> list[tuple[str, str]]:
    """Newest first: publish time and download id of the CSV versions ERCOT still offers."""
    listing = json.loads(_get(REPORT_LIST, {"reportTypeId": str(report)}))
    documents = [d["Document"] for d in listing["ListDocsByRptTypeRes"]["DocumentList"]]
    found = [(d["PublishDate"], d["DocID"]) for d in documents if d["FriendlyName"].endswith("_csv")]
    if not found:
        raise ValueError(f"ERCOT lists no files for report {report}")
    return sorted(found, reverse=True)


def native_load(folder: Path, now: pd.Timestamp) -> None:
    """Yearly demand workbooks. The last two years are refreshed, because ERCOT updates them monthly."""
    page = _get(LOAD_PAGE).decode("utf-8", "replace")
    for year in range(FIRST_LOAD_YEAR, now.year + 1):
        target = folder / f"Native_Load_{year}.xlsx"
        if target.exists() and year < now.year - 1:
            continue
        link = re.search(rf"https://www\.ercot\.com/files/docs/[\d/]+/Native_Load_{year}\.zip", page)
        if link is None:
            # The new year's file appears in February. Until then the daily reports cover it.
            log.warning("ERCOT has no Native Load file for %d yet", year)
            continue
        _write(target, _only_member(_get(link[0]), ".xlsx"))


def daily_actuals(folder: Path) -> None:
    """Last month of daily demand reports. ERCOT keeps them 31 days, so they are kept here for good."""
    for published, document in _reports(DAILY_ACTUALS):
        target = folder / "daily" / f"{published[:10]}.csv"
        if not target.exists():
            _write(target, _only_member(_get(REPORT_FILE, {"doclookupId": document}), ".csv"))


def latest(folder: Path) -> None:
    """Newest hourly actuals and newest seven-day forecast."""
    for name, report in (("today.csv", HOURLY_ACTUALS), ("ercot_forecast.csv", SEVEN_DAY_FORECAST)):
        _, document = _reports(report)[0]
        _write(folder / name, _only_member(_get(REPORT_FILE, {"doclookupId": document}), ".csv"))


def weather(folder: Path, now: pd.Timestamp) -> None:
    """Archived forecasts per city and month, then the coming days."""
    today = now.tz_convert("UTC").tz_localize(None).normalize()
    wanted = ",".join(["temperature_2m", *(f"temperature_2m_previous_day{k}" for k in range(1, 8))])
    for month in pd.period_range(FIRST_WEATHER_MONTH, today, freq="M"):
        settled = month.end_time + pd.Timedelta(days=5)
        end = month.end_time.normalize() if month != today.to_period("M") else today + pd.Timedelta(days=9)
        for city, (latitude, longitude, _) in CITIES.items():
            target = folder / f"m_{city}_{month.year}_{month.month:02d}.json"
            # A copy saved while the month was still running is incomplete, so its age matters too.
            if target.exists() and pd.Timestamp(target.stat().st_mtime, unit="s") > settled:
                continue
            query = {
                "latitude": str(latitude),
                "longitude": str(longitude),
                "hourly": wanted,
                "start_date": f"{month.start_time:%Y-%m-%d}",
                "end_date": f"{end:%Y-%m-%d}",
                "timezone": "GMT",
            }
            _write(target, _get(WEATHER, query))


def everything(folder: Path) -> None:
    """Bring the folder up to date."""
    now = pd.Timestamp.now(ZONE)
    native_load(folder, now)
    daily_actuals(folder)
    weather(folder, now)
    latest(folder)
