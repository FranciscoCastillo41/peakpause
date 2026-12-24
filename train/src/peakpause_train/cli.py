import argparse
import fcntl
import os
import signal
import sys
from dataclasses import fields
from pathlib import Path
from types import FrameType

import torch

from peakpause_train.config import TrainConfig
from peakpause_train.loop import Run

EXIT_FINISHED = 0
# The agent reads this as "saved, not finished": the same command continues the run.
EXIT_PAUSED = 75


class StopRequest:
    """Set by a signal, or by the agent dying, because nobody would pause this process any more."""

    def __init__(self) -> None:
        self._signalled = False
        self._agent = os.getppid()
        signal.signal(signal.SIGTERM, self._on_signal)
        signal.signal(signal.SIGINT, self._on_signal)

    def _on_signal(self, _signum: int, _frame: FrameType | None) -> None:
        self._signalled = True

    def __call__(self) -> bool:
        return self._signalled or os.getppid() != self._agent


def main() -> None:
    should_stop = StopRequest()
    args = _parse_args()
    config = TrainConfig(**{field.name: getattr(args, field.name) for field in fields(TrainConfig)})
    device = args.device
    if device == "auto":
        device = "mps" if torch.backends.mps.is_available() else "cpu"
    args.run_dir.mkdir(parents=True, exist_ok=True)
    with (args.run_dir / "lock").open("w") as lock:
        # Two processes on one run would overwrite each other's checkpoints.
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        outcome = Run(config, args.data, args.run_dir, device).train(args.checkpoint_every, should_stop)
    print(f"step {outcome.step} of {config.steps} on {device}", file=sys.stderr)
    sys.exit(EXIT_FINISHED if outcome.finished else EXIT_PAUSED)


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="peakpause-train")
    parser.add_argument("--data", type=Path, required=True, help="text file to learn from")
    parser.add_argument("--run-dir", type=Path, required=True, help="checkpoints, losses and result")
    parser.add_argument("--device", choices=["auto", "cpu", "mps"], default="auto")
    parser.add_argument("--checkpoint-every", type=int, default=200, help="steps between safety saves")
    for field in fields(TrainConfig):
        kind = type(field.default)
        parser.add_argument(f"--{field.name.replace('_', '-')}", type=kind, default=field.default)
    return parser.parse_args()
