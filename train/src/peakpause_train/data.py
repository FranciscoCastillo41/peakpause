import hashlib
from pathlib import Path

import numpy as np
import torch
from numpy.typing import NDArray

VOCAB_SIZE = 256


class ByteText:
    def __init__(self, path: Path, block_size: int) -> None:
        raw = path.read_bytes()
        if len(raw) <= block_size + 1:
            raise ValueError(f"{path} has {len(raw)} bytes, too few for a block of {block_size}")
        self.sha256 = hashlib.sha256(raw).hexdigest()
        self._bytes: NDArray[np.uint8] = np.frombuffer(raw, dtype=np.uint8)
        self._window = np.arange(block_size + 1)

    def batch(self, seed: int, step: int, batch_size: int) -> tuple[torch.Tensor, torch.Tensor]:
        """Depends only on the seed and step, so a paused run has no reading position to save."""
        rng = np.random.default_rng([seed, step])
        starts = rng.integers(0, len(self._bytes) - len(self._window) + 1, size=batch_size)
        windows = self._bytes[starts[:, None] + self._window]
        tokens = torch.from_numpy(windows.astype(np.int64))
        return tokens[:, :-1], tokens[:, 1:]
