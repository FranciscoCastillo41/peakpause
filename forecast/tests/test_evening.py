import base64
import json
from pathlib import Path
from typing import Any

import pandas as pd
import pytest
import requests

from peakcall import ledger
from peakcall.evening import publish_call
from peakcall.publish import AUTHOR, LogStore, OutdatedLogError
from peakcall.tables import ZONE

NOW = pd.Timestamp("2027-02-01 18:30", tz=ZONE)
STORE = LogStore("someone/somewhere", "secret")


def _call(day: int) -> dict[str, Any]:
    return {
        "day": f"2027-02-{day:02d}",
        "made_at": f"2027-02-{day - 1:02d}T18:30:00-06:00" if day > 1 else "2027-01-31T18:30:00-06:00",
        "window_opens": f"2027-02-{day:02d}T07:00:00-06:00",
        "window_start": 7,
    }


class FakeGitHub:
    """Holds one file the way GitHub's contents API does, including its refusal of stale writes."""

    def __init__(self) -> None:
        self.text: str | None = None
        self.version = 0
        self.encoding = self.blob_encoding = "base64"
        self.repository_status = 200
        self.commits: list[dict[str, Any]] = []

    def get(self, url: str, **_: object) -> requests.Response:
        if url.endswith("README.md"):
            return _response(self.repository_status, {})
        if self.text is None:
            return _response(404, {})
        encoding = self.blob_encoding if "/git/blobs/" in url else self.encoding
        content = base64.b64encode(self.text.encode()).decode() if encoding == "base64" else ""
        return _response(200, {"content": content, "encoding": encoding, "sha": str(self.version)})

    def put(self, _url: str, json: dict[str, Any], **_: object) -> requests.Response:
        expected = None if self.text is None else str(self.version)
        if json.get("sha") != expected:
            return _response(409, {})
        self.text = base64.b64decode(json["content"]).decode()
        self.version += 1
        self.commits.append(json)
        return _response(200, {})


def _response(status: int, body: dict[str, Any]) -> requests.Response:
    response = requests.Response()
    response.status_code = status
    response._content = json.dumps(body).encode()  # pyright: ignore[reportPrivateUsage]
    return response


@pytest.fixture
def github(monkeypatch: pytest.MonkeyPatch) -> FakeGitHub:
    fake = FakeGitHub()
    monkeypatch.setattr(requests, "get", fake.get)
    monkeypatch.setattr(requests, "put", fake.put)
    return fake


def test_first_call_starts_the_log(github: FakeGitHub, tmp_path: Path) -> None:
    publish_call(STORE, tmp_path / "calls.jsonl", NOW, lambda: _call(2))
    assert github.text == (tmp_path / "calls.jsonl").read_text()
    assert github.commits[0]["message"] == "Call for 2027-02-02"
    assert github.commits[0]["author"] == github.commits[0]["committer"] == AUTHOR


def test_a_second_run_the_same_evening_changes_nothing(github: FakeGitHub, tmp_path: Path) -> None:
    for _ in range(2):
        publish_call(STORE, tmp_path / "calls.jsonl", NOW, lambda: _call(2))
    assert len(github.commits) == 1


def test_the_next_evening_adds_to_the_published_log(github: FakeGitHub, tmp_path: Path) -> None:
    publish_call(STORE, tmp_path / "first.jsonl", NOW, lambda: _call(2))
    publish_call(STORE, tmp_path / "second.jsonl", NOW + pd.Timedelta(days=1), lambda: _call(3))
    assert [entry["call"]["day"] for entry in ledger.read(tmp_path / "second.jsonl")] == [
        "2027-02-02",
        "2027-02-03",
    ]
    assert len(github.commits) == 2


def test_a_log_too_large_for_the_contents_api_still_grows(github: FakeGitHub, tmp_path: Path) -> None:
    publish_call(STORE, tmp_path / "first.jsonl", NOW, lambda: _call(2))
    github.encoding = "none"
    publish_call(STORE, tmp_path / "second.jsonl", NOW + pd.Timedelta(days=1), lambda: _call(3))
    assert len(ledger.read(tmp_path / "second.jsonl")) == 2


def test_two_runs_at_once_publish_one_call(github: FakeGitHub, tmp_path: Path) -> None:
    def call_while_another_run_publishes() -> dict[str, Any]:
        publish_call(STORE, tmp_path / "other.jsonl", NOW, lambda: _call(2))
        return _call(2)

    publish_call(STORE, tmp_path / "calls.jsonl", NOW, call_while_another_run_publishes)
    assert len(github.commits) == 1
    assert (tmp_path / "calls.jsonl").read_text() == github.text


def test_a_log_that_changed_meanwhile_is_not_overwritten(github: FakeGitHub, tmp_path: Path) -> None:
    github.text = ""

    def call_while_the_log_changes() -> dict[str, Any]:
        github.version += 1
        return _call(2)

    with pytest.raises(OutdatedLogError):
        publish_call(STORE, tmp_path / "calls.jsonl", NOW, call_while_the_log_changes)
    assert github.commits == []


@pytest.mark.parametrize("time", ["2027-02-01 00:41", "2027-02-01 17:59"])
def test_a_run_outside_the_evening_does_nothing(github: FakeGitHub, tmp_path: Path, time: str) -> None:
    publish_call(STORE, tmp_path / "calls.jsonl", pd.Timestamp(time, tz=ZONE), lambda: _call(2))
    assert github.commits == []
    assert not (tmp_path / "calls.jsonl").exists()


@pytest.mark.parametrize(("status", "encoding", "text"), [(404, "base64", None), (200, "none", "")])
def test_an_unreadable_log_is_not_taken_for_an_empty_one(
    github: FakeGitHub, tmp_path: Path, status: int, encoding: str, text: str | None
) -> None:
    github.repository_status, github.encoding, github.text = status, encoding, text
    github.blob_encoding = encoding
    with pytest.raises((requests.HTTPError, ValueError)):
        publish_call(STORE, tmp_path / "calls.jsonl", NOW, lambda: _call(2))
    assert github.commits == []


def test_unpublished_local_calls_are_not_thrown_away(github: FakeGitHub, tmp_path: Path) -> None:
    ledger.append(tmp_path / "calls.jsonl", _call(1))
    with pytest.raises(ValueError, match="never published"):
        publish_call(STORE, tmp_path / "calls.jsonl", NOW, lambda: _call(2))
    assert github.commits == []
