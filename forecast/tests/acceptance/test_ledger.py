"""The public record cannot be edited quietly, and no call can be added late."""

import json
from pathlib import Path
from typing import Any

import pytest

from peakcall import ledger
from peakcall.ledger import BrokenLedgerError


def _call(day: int, **changes: str | float) -> dict[str, Any]:
    return {
        "day": f"2027-02-{day:02d}",
        "made_at": f"2027-02-{day - 1:02d}T19:00:00-06:00",
        "window_opens": f"2027-02-{day:02d}T07:00:00-06:00",
        "window_start": 7,
        "chance": 0.1,
    } | changes


@pytest.fixture
def log(tmp_path: Path) -> Path:
    path = tmp_path / "calls.jsonl"
    for day in (2, 3, 4):
        ledger.append(path, _call(day))
    return path


def test_untouched_log_reads_back(log: Path) -> None:
    assert [e["call"]["day"] for e in ledger.read(log)] == ["2027-02-02", "2027-02-03", "2027-02-04"]


@pytest.mark.parametrize("line", [0, 1, 2])
def test_an_edited_call_is_caught(log: Path, line: int) -> None:
    lines = log.read_text().splitlines()
    entry = json.loads(lines[line])
    entry["call"]["chance"] = 0.9
    lines[line] = json.dumps(entry)
    log.write_text("\n".join(lines) + "\n")
    with pytest.raises(BrokenLedgerError, match=f"entry {line + 1}"):
        ledger.read(log)


def test_a_removed_or_reordered_call_is_caught(log: Path) -> None:
    first, second, third = log.read_text().splitlines()
    for lines in ([first, third], [second, third], [second, first, third]):
        log.write_text("\n".join(lines) + "\n")
        with pytest.raises(BrokenLedgerError):
            ledger.read(log)


@pytest.mark.parametrize("made_at", ["2027-02-05T07:00:00-06:00", "2027-02-05T13:00:01+00:00"])
def test_a_call_made_after_the_window_opens_is_refused(log: Path, made_at: str) -> None:
    before = log.read_bytes()
    with pytest.raises(BrokenLedgerError, match="after its window opened"):
        ledger.append(log, _call(5, made_at=made_at))
    assert log.read_bytes() == before


def test_the_opening_time_has_to_match_the_window(log: Path) -> None:
    for wrong in ("2027-12-31T07:00:00-06:00", "2027-02-05T09:00:00-06:00"):
        with pytest.raises(BrokenLedgerError, match="does not match"):
            ledger.append(log, _call(5, window_opens=wrong))


def test_a_second_hidden_value_for_a_field_is_caught(log: Path) -> None:
    log.write_text(log.read_text().replace('"chance": 0.1', '"chance": 0.9, "chance": 0.1', 1))
    with pytest.raises(BrokenLedgerError, match="wrong fields"):
        ledger.read(log)


def test_a_day_gets_one_call(log: Path) -> None:
    with pytest.raises(BrokenLedgerError, match="already has a call"):
        ledger.append(log, _call(4, chance=0.5))


def test_a_cut_off_last_line_is_caught(log: Path) -> None:
    log.write_text(log.read_text().rstrip("\n"))
    with pytest.raises(BrokenLedgerError, match="cut off"):
        ledger.append(log, _call(5))


def test_a_note_added_beside_a_call_is_caught(log: Path) -> None:
    entry = json.loads(log.read_text().splitlines()[0]) | {"correction": "the chance was 0.9"}
    log.write_text(json.dumps(entry) + "\n")
    with pytest.raises(BrokenLedgerError, match="wrong fields"):
        ledger.read(log)


def test_nothing_is_added_to_a_broken_log(log: Path) -> None:
    log.write_text(log.read_text().replace("0.1", "0.2"))
    with pytest.raises(BrokenLedgerError):
        ledger.append(log, _call(5))
