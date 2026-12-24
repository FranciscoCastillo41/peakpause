import fcntl
import hashlib
import io
import os
import sys
from collections.abc import Buffer
from dataclasses import dataclass
from pathlib import Path
from typing import Any, BinaryIO, cast

import torch

KEEP = 2


class CheckpointError(Exception):
    pass


@dataclass(frozen=True)
class Checkpoint:
    step: int
    fingerprint: str
    state: dict[str, Any]


class _HashingFile(io.BufferedIOBase):
    """Hashes while writing, so a save never holds a second copy of the model in memory."""

    def __init__(self, file: BinaryIO) -> None:
        super().__init__()
        self._file = file
        self.digest = hashlib.sha256()

    def write(self, data: Buffer, /) -> int:
        self.digest.update(data)
        return self._file.write(data)


def save(directory: Path, checkpoint: Checkpoint) -> Path:
    directory.mkdir(parents=True, exist_ok=True)
    unfinished = directory / "unfinished"
    with unfinished.open("wb") as file:
        hashing = _HashingFile(file)
        torch.save(vars(checkpoint), cast(BinaryIO, hashing))
        file.flush()
        _sync(file.fileno())
    # The name holds the digest, so a file that was cut short or altered no longer matches its name.
    final = directory / f"step-{checkpoint.step:09d}-{hashing.digest.hexdigest()}.ckpt"
    unfinished.replace(final)
    _sync_directory(directory)
    for old in _newest_first(directory)[KEEP:]:
        old.unlink()
    return final


def load_latest(directory: Path, fingerprint: str) -> Checkpoint | None:
    paths = _newest_first(directory)
    for path in paths:
        if _is_intact(path):
            # Mapped from disk, so the weights are only read once, straight into the model.
            checkpoint = Checkpoint(**torch.load(path, map_location="cpu", weights_only=True, mmap=True))
            if checkpoint.fingerprint != fingerprint:
                raise CheckpointError(f"{path} was made with a different config, dataset or device")
            return checkpoint
    if paths:
        raise CheckpointError(f"all {len(paths)} checkpoints in {directory} are damaged")
    return None


def _is_intact(path: Path) -> bool:
    with path.open("rb") as file:
        return path.stem.endswith(hashlib.file_digest(file, "sha256").hexdigest())


def _newest_first(directory: Path) -> list[Path]:
    return sorted(directory.glob("step-*.ckpt"), reverse=True)


def _sync(descriptor: int) -> None:
    if sys.platform == "darwin":
        # On a Mac, fsync leaves the data in the drive's own cache, where a power cut can lose it.
        fcntl.fcntl(descriptor, fcntl.F_FULLFSYNC)
    else:
        os.fsync(descriptor)


def _sync_directory(directory: Path) -> None:
    descriptor = os.open(directory, os.O_RDONLY)
    try:
        _sync(descriptor)
    finally:
        os.close(descriptor)
