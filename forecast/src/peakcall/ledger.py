"""An append-only log where every entry carries the hash of the one before it.

The chain shows edits inside the file. It can't show that recent entries were cut off or that the
whole file was rewritten, so scripts/check.sh also compares the log with the one on the main branch.
"""

import hashlib
import json
from collections.abc import Mapping
from datetime import datetime
from pathlib import Path
from typing import Any

FIRST_PREVIOUS = "0" * 64
ENTRY_KEYS = {"number", "previous", "call", "hash"}

type Entry = dict[str, Any]


class BrokenLedgerError(Exception):
    pass


def read(path: Path) -> list[Entry]:
    text = path.read_text(encoding="utf-8") if path.exists() else ""
    if text and not text.endswith("\n"):
        raise BrokenLedgerError("the last line is cut off")
    entries: list[Entry] = []
    for line in text.splitlines():
        entry = _parse(line, position=len(entries) + 1)
        _check_follows(entries, entry)
        entries.append(entry)
    return entries


def append(path: Path, call: Mapping[str, Any]) -> Entry:
    entries = read(path)
    entry: Entry = {
        "number": len(entries) + 1,
        "previous": entries[-1]["hash"] if entries else FIRST_PREVIOUS,
        "call": dict(call),
    }
    entry["hash"] = _digest(entry)
    _check_follows(entries, entry)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as file:
        file.write(json.dumps(entry, sort_keys=True, allow_nan=False) + "\n")
    return entry


def _parse(line: str, position: int) -> Entry:
    try:
        entry: Entry = json.loads(line)
    except ValueError as error:
        raise BrokenLedgerError(f"entry {position} is not JSON") from error
    if set(entry) != ENTRY_KEYS:
        raise BrokenLedgerError(f"entry {position} has the wrong fields")
    return entry


def _check_follows(entries: list[Entry], entry: Entry) -> None:
    position, call = len(entries) + 1, entry["call"]
    previous = entries[-1]["hash"] if entries else FIRST_PREVIOUS
    if (entry["number"], entry["previous"], entry["hash"]) != (position, previous, _digest(entry)):
        raise BrokenLedgerError(f"entry {position} was changed, removed or reordered")
    if entries and call["day"] <= entries[-1]["call"]["day"]:
        raise BrokenLedgerError(f"entry {position}: {call['day']} already has a call")
    if datetime.fromisoformat(call["made_at"]) >= datetime.fromisoformat(call["window_opens"]):
        raise BrokenLedgerError(f"entry {position} was made after its window opened")


def _digest(entry: Entry) -> str:
    body = {key: value for key, value in entry.items() if key != "hash"}
    text = json.dumps(body, sort_keys=True, separators=(",", ":"), allow_nan=False)
    return hashlib.sha256(text.encode()).hexdigest()
