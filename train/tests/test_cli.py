import fcntl
import json
import shlex
import signal
import subprocess
import sys
import time
from collections.abc import Callable
from pathlib import Path

from peakpause_train.cli import EXIT_FINISHED, EXIT_PAUSED

SMALL = [
    *("--device", "cpu", "--layers", "1", "--heads", "2"),
    *("--batch-size", "2", "--block-size", "16", "--width", "16"),
]


def command(text: Path, run_dir: Path, steps: int) -> list[str]:
    start = [sys.executable, "-c", "from peakpause_train.cli import main; main()"]
    return [*start, "--data", str(text), "--run-dir", str(run_dir), "--steps", str(steps), *SMALL]


def wait_until(done: Callable[[], bool]) -> None:
    deadline = time.monotonic() + 60
    while not done():
        assert time.monotonic() < deadline, "timed out"
        time.sleep(0.05)


def test_sigterm_saves_and_exits_75_then_the_same_command_finishes(tmp_path: Path) -> None:
    text = tmp_path / "text.txt"
    text.write_bytes(b"power down before the peak. " * 40)
    metrics = tmp_path / "run/metrics.jsonl"
    process = subprocess.Popen(command(text, tmp_path / "run", 3000))
    wait_until(lambda: metrics.exists() and metrics.stat().st_size > 0)
    process.send_signal(signal.SIGTERM)
    assert process.wait(timeout=30) == EXIT_PAUSED
    assert not (tmp_path / "run/result.json").exists()

    assert subprocess.run(command(text, tmp_path / "run", 3000), check=False).returncode == EXIT_FINISHED
    assert json.loads((tmp_path / "run/result.json").read_text())["step"] == 3000


def test_training_saves_and_leaves_when_the_agent_dies(tmp_path: Path) -> None:
    text = tmp_path / "text.txt"
    text.write_bytes(b"nobody is left to pause this. " * 40)
    run = tmp_path / "run"
    job = shlex.join(command(text, run, 1_000_000))
    agent = subprocess.Popen(["sh", "-c", f"{job} & wait"])
    wait_until(lambda: (run / "metrics.jsonl").exists() and (run / "metrics.jsonl").stat().st_size > 0)
    agent.kill()
    agent.wait()
    wait_until(lambda: any((run / "checkpoints").glob("*.ckpt")))


def test_a_second_process_on_the_same_run_is_refused(tmp_path: Path) -> None:
    text = tmp_path / "text.txt"
    text.write_bytes(b"one writer only. " * 40)
    with (tmp_path / "lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        refused = subprocess.run(command(text, tmp_path, 5), check=False, capture_output=True)
    assert refused.returncode not in (EXIT_FINISHED, EXIT_PAUSED)
    assert not (tmp_path / "checkpoints").exists()
