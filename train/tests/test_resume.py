import json
from collections.abc import Callable
from pathlib import Path

import pytest
import torch

from peakpause_train import checkpoint
from peakpause_train.checkpoint import CheckpointError
from peakpause_train.config import TrainConfig
from peakpause_train.data import ByteText
from peakpause_train.loop import Outcome, Run

CONFIG = TrainConfig(steps=12, batch_size=2, block_size=16, layers=2, heads=2, width=16, dropout=0.2)


@pytest.fixture
def text(tmp_path: Path) -> Path:
    path = tmp_path / "text.txt"
    path.write_bytes(bytes(range(32, 127)) * 40)
    return path


def start(text: Path, run_dir: Path, every: int, should_stop: Callable[[], bool]) -> Outcome:
    return Run(CONFIG, text, run_dir, "cpu").train(every, should_stop)


def run(text: Path, run_dir: Path, *, stop_after: int | None = None, every: int = 1000) -> Outcome:
    polls = 0

    def should_stop() -> bool:
        nonlocal polls
        polls += 1
        return stop_after is not None and polls > stop_after

    return start(text, run_dir, every, should_stop)


def result(run_dir: Path) -> str:
    return json.loads((run_dir / "result.json").read_text())["weights_sha256"]


def test_a_paused_run_ends_with_identical_weights_and_losses(text: Path, tmp_path: Path) -> None:
    assert run(text, tmp_path / "straight") == Outcome(12, finished=True)

    assert run(text, tmp_path / "paused", stop_after=5) == Outcome(5, finished=False)
    assert run(text, tmp_path / "paused", stop_after=1) == Outcome(6, finished=False)
    assert run(text, tmp_path / "paused") == Outcome(12, finished=True)

    assert result(tmp_path / "paused") == result(tmp_path / "straight")
    assert (tmp_path / "paused/metrics.jsonl").read_text() == (
        tmp_path / "straight/metrics.jsonl"
    ).read_text()


def test_forgetting_the_random_state_would_be_caught(text: Path, tmp_path: Path) -> None:
    """Guards the test above: dropout must make a sloppy resume visibly different."""
    run(text, tmp_path / "straight")
    run(text, tmp_path / "sloppy", stop_after=5)
    directory = tmp_path / "sloppy/checkpoints"
    fingerprint = CONFIG.fingerprint(ByteText(text, CONFIG.block_size).sha256, "cpu")
    saved = checkpoint.load_latest(directory, fingerprint)
    assert saved is not None
    saved.state["rng"]["cpu"] = torch.Generator().manual_seed(999).get_state()
    for path in directory.glob("*.ckpt"):
        path.unlink()
    checkpoint.save(directory, saved)
    run(text, tmp_path / "sloppy")
    assert result(tmp_path / "sloppy") != result(tmp_path / "straight")


def test_a_hard_kill_repeats_the_lost_steps_and_still_matches(text: Path, tmp_path: Path) -> None:
    run(text, tmp_path / "straight")

    class PowerCutError(Exception):
        pass

    def power_cut_after(polls: int) -> Callable[[], bool]:
        remaining = iter(range(polls))

        def should_stop() -> bool:
            if next(remaining, None) is None:
                raise PowerCutError
            return False

        return should_stop

    with pytest.raises(PowerCutError):
        start(text, tmp_path / "killed", 4, power_cut_after(7))
    with (tmp_path / "killed/metrics.jsonl").open("a") as log:
        log.write('{"step": 8, "lo')
    run(text, tmp_path / "killed")

    assert result(tmp_path / "killed") == result(tmp_path / "straight")
    assert (tmp_path / "killed/metrics.jsonl").read_text() == (
        tmp_path / "straight/metrics.jsonl"
    ).read_text()


def test_a_damaged_checkpoint_falls_back_to_the_one_before(text: Path, tmp_path: Path) -> None:
    run(text, tmp_path / "straight")
    run(text, tmp_path / "run", stop_after=9, every=4)
    newest = max((tmp_path / "run/checkpoints").glob("*.ckpt"))
    newest.write_bytes(newest.read_bytes()[:-10])
    run(text, tmp_path / "run")
    assert result(tmp_path / "run") == result(tmp_path / "straight")


def test_all_checkpoints_damaged_stops_instead_of_starting_over(text: Path, tmp_path: Path) -> None:
    run(text, tmp_path / "run", stop_after=3)
    for path in (tmp_path / "run/checkpoints").glob("*.ckpt"):
        path.write_bytes(b"not a checkpoint")
    with pytest.raises(CheckpointError, match="damaged"):
        run(text, tmp_path / "run")


def test_a_different_dataset_is_refused(text: Path, tmp_path: Path) -> None:
    run(text, tmp_path / "run", stop_after=3)
    text.write_bytes(text.read_bytes() + b"!")
    with pytest.raises(CheckpointError, match="different"):
        run(text, tmp_path / "run")


def test_only_the_newest_checkpoints_are_kept(text: Path, tmp_path: Path) -> None:
    run(text, tmp_path / "run", every=2)
    names = sorted(path.name for path in (tmp_path / "run/checkpoints").iterdir())
    assert [name[:14] for name in names] == ["step-000000010", "step-000000012"]
