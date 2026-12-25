import logging
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pandas as pd

from peakcall import ledger
from peakcall.live import EARLIEST_HOUR
from peakcall.publish import LogStore, OutdatedLogError
from peakcall.tables import ONE_DAY, ZONE

log = logging.getLogger(__name__)


def publish_call(
    store: LogStore, path: Path, now: pd.Timestamp, make_call: Callable[[], dict[str, Any]]
) -> None:
    """Publish tomorrow's call unless it is too early or already out, so extra runs are harmless."""
    local = now.tz_convert(ZONE).tz_localize(None)
    if local.hour < EARLIEST_HOUR:
        log.info("nothing to do before %d:00 Central", EARLIEST_HOUR)
        return
    tomorrow = f"{local + ONE_DAY:%Y-%m-%d}"
    published = store.read()
    if path.exists() and not published.text.startswith(path.read_text(encoding="utf-8")):
        raise ValueError(f"{path} has calls that were never published")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(published.text, encoding="utf-8")
    if _has_call_for(tomorrow, path):
        log.info("the call for %s is already published", tomorrow)
        return
    entry = ledger.append(path, make_call())
    try:
        store.write(path.read_text(encoding="utf-8"), published, f"Call for {entry['call']['day']}")
    except OutdatedLogError:
        path.write_text(store.read().text, encoding="utf-8")
        if not _has_call_for(tomorrow, path):
            raise
        log.info("another run published the call for %s first", tomorrow)
        return
    log.info("published the call for %s", entry["call"]["day"])


def _has_call_for(day: str, path: Path) -> bool:
    entries = ledger.read(path)
    return bool(entries) and entries[-1]["call"]["day"] == day
