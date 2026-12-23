"""An append-only file of calls, where each entry carries the hash of the one before it.

Changing, removing or reordering an old entry breaks every hash after it. The chain alone does not
stop someone rewriting the whole file, so the latest hash also has to be public before the window opens.
"""

import hashlib
import json
from collections.abc import Mapping
from datetime import datetime
from pathlib import Path
from typing import Any

FIRST = "0" * 64

type Entry = dict[str, Any]


class BrokenLedgerError(Exception):
    """The file is not an untouched chain of calls made in time."""


def _digest(body: Mapping[str, Any]) -> str:
    text = json.dumps(body, sort_keys=True, separators=(",", ":"), allow_nan=False)
    return hashlib.sha256(text.encode()).hexdigest()


def read(path: Path) -> list[Entry]:
    """Read and check every entry. Raises BrokenLedgerError at the first one that does not hold."""
    entries: list[Entry] = []
    previous, last_day = FIRST, ""
    lines = path.read_text(encoding="utf-8").splitlines() if path.exists() else []
    for number, line in enumerate(lines, start=1):
        try:
            entry: Entry = json.loads(line)
            body = {key: entry[key] for key in ("number", "previous", "call")}
            call, digest = entry["call"], entry["hash"]
            _check_in_time(call)
            day = str(call["day"])
        except (ValueError, KeyError, TypeError) as error:
            raise BrokenLedgerError(f"entry {number}: {error}") from error
        if entry["number"] != number or entry["previous"] != previous or digest != _digest(body):
            raise BrokenLedgerError(f"entry {number} was changed, removed or reordered")
        if day <= last_day:
            raise BrokenLedgerError(f"entry {number}: {day} already has a call")
        entries.append(entry)
        previous, last_day = digest, day
    return entries


def append(path: Path, call: Mapping[str, Any]) -> Entry:
    """Add one call. Refuses a second call for a day, and a call made after its window opened."""
    entries = read(path)
    _check_in_time(call)
    if entries and str(call["day"]) <= str(entries[-1]["call"]["day"]):
        raise BrokenLedgerError(f"{call['day']} already has a call, or is in the past")
    body = {
        "number": len(entries) + 1,
        "previous": entries[-1]["hash"] if entries else FIRST,
        "call": dict(call),
    }
    entry = body | {"hash": _digest(body)}
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as file:
        file.write(json.dumps(entry, sort_keys=True, allow_nan=False) + "\n")
    return entry


def _check_in_time(call: Mapping[str, Any]) -> None:
    made, opens = datetime.fromisoformat(call["made_at"]), datetime.fromisoformat(call["window_opens"])
    if made.tzinfo is None or opens.tzinfo is None:
        raise BrokenLedgerError("times need a time zone")
    if made >= opens:
        raise BrokenLedgerError(f"call for {call['day']} was made after its window opened")
