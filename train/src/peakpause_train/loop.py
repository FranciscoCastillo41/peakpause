import hashlib
import json
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any, TextIO

import torch
from torch.nn import functional

from peakpause_train import checkpoint
from peakpause_train.checkpoint import Checkpoint
from peakpause_train.config import TrainConfig
from peakpause_train.data import ByteText
from peakpause_train.model import TinyGpt

# Reading a loss makes the processor wait for the GPU, so losses are fetched in groups.
STEPS_PER_LOSS_READ = 10


@dataclass(frozen=True)
class Outcome:
    step: int
    finished: bool


class Run:
    def __init__(self, config: TrainConfig, data_path: Path, run_dir: Path, device: str) -> None:
        torch.use_deterministic_algorithms(True)
        torch.manual_seed(config.seed)
        self._config = config
        self._device = device
        self._run_dir = run_dir
        self._text = ByteText(data_path, config.block_size)
        self._fingerprint = config.fingerprint(self._text.sha256, device)
        self._model = TinyGpt(config).to(device)
        self._optimizer = torch.optim.AdamW(
            self._model.parameters(), lr=config.learning_rate, weight_decay=config.weight_decay, fused=True
        )
        self._step = 0
        self._saved_step: int | None = None
        self._unread_losses: list[torch.Tensor] = []

    def train(self, checkpoint_every: int, should_stop: Callable[[], bool]) -> Outcome:
        self._resume()
        metrics = self._run_dir / "metrics.jsonl"
        _drop_metrics_after(metrics, self._step)
        with metrics.open("a", encoding="utf-8") as log:
            while self._step < self._config.steps and not should_stop():
                self._unread_losses.append(self._train_step())
                if len(self._unread_losses) == STEPS_PER_LOSS_READ:
                    self._log_losses(log)
                if self._step % checkpoint_every == 0:
                    self._log_losses(log)
                    self._save()
            self._log_losses(log)
        if self._saved_step != self._step:
            self._save()
        finished = self._step >= self._config.steps
        if finished:
            self._write_result()
        return Outcome(self._step, finished)

    def _train_step(self) -> torch.Tensor:
        inputs, targets = self._text.batch(self._config.seed, self._step, self._config.batch_size)
        logits = self._model(inputs.to(self._device))
        loss = functional.cross_entropy(logits.flatten(0, 1), targets.to(self._device).flatten())
        self._optimizer.zero_grad(set_to_none=True)
        loss.backward()
        torch.nn.utils.clip_grad_norm_(self._model.parameters(), self._config.grad_clip)
        self._optimizer.step()
        self._step += 1
        return loss.detach()

    def _log_losses(self, log: TextIO) -> None:
        if not self._unread_losses:
            return
        first = self._step - len(self._unread_losses) + 1
        for step, loss in enumerate(torch.stack(self._unread_losses).tolist(), start=first):
            log.write(json.dumps({"step": step, "loss": loss}) + "\n")
        log.flush()
        self._unread_losses.clear()

    def _resume(self) -> None:
        self._run_dir.mkdir(parents=True, exist_ok=True)
        saved = checkpoint.load_latest(self._run_dir / "checkpoints", self._fingerprint)
        if saved is None:
            return
        self._model.load_state_dict(saved.state["model"])
        self._optimizer.load_state_dict(saved.state["optimizer"])
        torch.set_rng_state(saved.state["rng"]["cpu"])
        if self._device == "mps":
            torch.mps.set_rng_state(saved.state["rng"]["mps"])
        self._step = self._saved_step = saved.step

    def _save(self) -> None:
        rng = {"cpu": torch.get_rng_state()}
        if self._device == "mps":
            rng["mps"] = torch.mps.get_rng_state()
        state: dict[str, Any] = {
            "model": self._model.state_dict(),
            "optimizer": self._optimizer.state_dict(),
            "rng": rng,
        }
        checkpoint.save(self._run_dir / "checkpoints", Checkpoint(self._step, self._fingerprint, state))
        self._saved_step = self._step

    def _write_result(self) -> None:
        result = {
            "step": self._step,
            "weights_sha256": weights_sha256(self._model),
            "fingerprint": self._fingerprint,
        }
        (self._run_dir / "result.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")


def weights_sha256(model: torch.nn.Module) -> str:
    digest = hashlib.sha256()
    for name, tensor in sorted(model.state_dict().items()):
        digest.update(name.encode())
        digest.update(tensor.cpu().numpy())
    return digest.hexdigest()


def _drop_metrics_after(path: Path, step: int) -> None:
    """After a hard kill the losses can be ahead of the checkpoint. Those steps will run again."""
    if not path.exists():
        return
    kept: list[str] = []
    for line in path.read_text(encoding="utf-8").splitlines(keepends=True):
        if not line.endswith("\n") or json.loads(line)["step"] > step:
            break
        kept.append(line)
    temporary = path.with_suffix(".tmp")
    temporary.write_text("".join(kept), encoding="utf-8")
    temporary.replace(path)
