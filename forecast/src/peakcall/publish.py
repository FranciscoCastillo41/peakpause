"""Keeps the public call log on GitHub, whose own record of each push shows when a call was made."""

import base64
from dataclasses import dataclass
from typing import Any

import requests

API = "https://api.github.com"
LOG_PATH = "ledger/calls.jsonl"
BRANCH = "main"
TIMEOUT = (8, 30)
NOT_FOUND = 404
CONFLICT = 409
# Without this, GitHub would publish the token owner's own email address with every call.
AUTHOR = {"name": "peakpause", "email": "calls@peakpause.invalid"}


class OutdatedLogError(Exception):
    pass


@dataclass(frozen=True)
class PublishedLog:
    text: str
    version: str | None


@dataclass(frozen=True)
class LogStore:
    repository: str
    token: str

    def read(self) -> PublishedLog:
        response = requests.get(self._url, params={"ref": BRANCH}, headers=self._headers, timeout=TIMEOUT)
        if response.status_code == NOT_FOUND:
            self._check_repository_is_reachable()
            return PublishedLog("", None)
        response.raise_for_status()
        file = response.json()
        # Above 1 MB GitHub leaves the content out here. Reading that as empty would restart the log.
        if file["encoding"] != "base64":
            file = self._read_blob(file["sha"])
        return PublishedLog(base64.b64decode(file["content"]).decode("utf-8"), file["sha"])

    def write(self, text: str, replacing: PublishedLog, message: str) -> None:
        body: dict[str, Any] = {
            "message": message,
            "branch": BRANCH,
            "content": base64.b64encode(text.encode("utf-8")).decode("ascii"),
            "author": AUTHOR,
            "committer": AUTHOR,
        }
        # GitHub refuses the write if the log changed since this version was read.
        if replacing.version is not None:
            body["sha"] = replacing.version
        response = requests.put(self._url, json=body, headers=self._headers, timeout=TIMEOUT)
        if response.status_code == CONFLICT:
            raise OutdatedLogError("the log changed on GitHub since it was read")
        response.raise_for_status()

    def _read_blob(self, sha: str) -> dict[str, Any]:
        url = f"{API}/repos/{self.repository}/git/blobs/{sha}"
        response = requests.get(url, headers=self._headers, timeout=TIMEOUT)
        response.raise_for_status()
        blob = response.json()
        if blob["encoding"] != "base64":
            raise ValueError("GitHub did not return the call log")
        return blob

    def _check_repository_is_reachable(self) -> None:
        # A token without access also gets "not found", which must not look like an empty log.
        url = f"{API}/repos/{self.repository}/contents/README.md"
        requests.get(url, headers=self._headers, timeout=TIMEOUT).raise_for_status()

    @property
    def _url(self) -> str:
        return f"{API}/repos/{self.repository}/contents/{LOG_PATH}"

    @property
    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.token}", "Accept": "application/vnd.github+json"}
