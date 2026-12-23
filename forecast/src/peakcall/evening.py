import logging
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pandas as pd

from peakcall import ledger
from peakcall.publish import LogStore
from peakcall.tables import ONE_DAY, ZONE

log = logging.getLogger(__name__)


def publish_call(
    store: LogStore, path: Path, now: pd.Timestamp, make_call: Callable[[], dict[str, Any]]
) -> None:
    """Publish tomorrow's call unless it is out already, so a later run can stand in for a failed one."""
    published = store.read()
    if path.exists() and not published.text.startswith(path.read_text(encoding="utf-8")):
        raise ValueError(f"{path} has calls that were never published")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(published.text, encoding="utf-8")
    entries = ledger.read(path)
    tomorrow = f"{now.tz_convert(ZONE).tz_localize(None) + ONE_DAY:%Y-%m-%d}"
    if entries and entries[-1]["call"]["day"] == tomorrow:
        log.info("the call for %s is already published", tomorrow)
        return
    entry = ledger.append(path, make_call())
    store.write(path.read_text(encoding="utf-8"), published, f"Call for {entry['call']['day']}")
    log.info("published the call for %s", entry["call"]["day"])
