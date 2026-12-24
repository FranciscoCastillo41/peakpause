import hashlib
import json
from dataclasses import asdict, dataclass


@dataclass(frozen=True)
class TrainConfig:
    steps: int = 2000
    seed: int = 1
    batch_size: int = 32
    block_size: int = 256
    layers: int = 6
    heads: int = 6
    width: int = 384
    dropout: float = 0.1
    learning_rate: float = 3e-4
    weight_decay: float = 0.1
    grad_clip: float = 1.0

    def fingerprint(self, data_sha256: str, device: str) -> str:
        """Names what a checkpoint may continue. On the CPU, equal fingerprints also mean equal weights."""
        payload = json.dumps({**asdict(self), "data": data_sha256, "device": device}, sort_keys=True)
        return hashlib.sha256(payload.encode()).hexdigest()
