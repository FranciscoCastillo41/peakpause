"""An append-only log where every entry carries the hash of the one before it.

The chain shows edits inside the file. It can't show that the end was cut off or the whole file
rewritten, so scripts/check.sh also compares it with an earlier commit. And `made_at` is only our
own word: the proof that a call was on time is when it was pushed.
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
        file.write(_to_line(entry) + "\n")
    return entry


def _parse(line: str, position: int) -> Entry:
    try:
        entry: Entry = json.loads(line)
    except ValueError as error:
        raise BrokenLedgerError(f"entry {position} is not JSON") from error
    # Reading keeps only the last of two equal keys, so a line must also be exactly what we would write.
    if set(entry) != ENTRY_KEYS or line != _to_line(entry):
        raise BrokenLedgerError(f"entry {position} has the wrong fields")
    return entry


def _check_follows(entries: list[Entry], entry: Entry) -> None:
    position, call = len(entries) + 1, entry["call"]
    previous = entries[-1]["hash"] if entries else FIRST_PREVIOUS
    if (entry["number"], entry["previous"], entry["hash"]) != (position, previous, _digest(entry)):
        raise BrokenLedgerError(f"entry {position} was changed, removed or reordered")
    if entries and call["day"] <= entries[-1]["call"]["day"]:
        raise BrokenLedgerError(f"entry {position}: {call['day']} already has a call")
    opens = datetime.fromisoformat(call["window_opens"])
    if (f"{opens:%Y-%m-%d}", opens.hour) != (call["day"], call["window_start"]):
        raise BrokenLedgerError(f"entry {position}: the opening time does not match the window")
    if datetime.fromisoformat(call["made_at"]) >= opens:
        raise BrokenLedgerError(f"entry {position} was made after its window opened")


def _to_line(entry: Entry) -> str:
    return json.dumps(entry, sort_keys=True, allow_nan=False)


def _digest(entry: Entry) -> str:
    body = {key: value for key, value in entry.items() if key != "hash"}
    text = json.dumps(body, sort_keys=True, separators=(",", ":"), allow_nan=False)
    return hashlib.sha256(text.encode()).hexdigest()
