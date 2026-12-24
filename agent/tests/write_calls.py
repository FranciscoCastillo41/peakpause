"""Writes tests/data/calls.jsonl with the forecast's own code, so both sides agree on the format."""

import sys
from pathlib import Path

from peakcall import ledger


def _site(cost: float, pause: bool) -> dict[str, object]:
    methods = {"forecast": pause, "ercot_forecast": True, "simple_rule": True, "ercot_rule": False}
    return {"pause_cost_per_mwh": cost, "simple_rule": "simple rule at 95% from day 1", "pause": methods}


def _call(day: int) -> dict[str, object]:
    return {
        "day": f"2027-02-{day:02d}",
        "made_at": f"2027-02-{day - 1:02d}T18:45:10-06:00",
        "window_opens": f"2027-02-{day:02d}T07:00:00-06:00",
        "window_start": 7,
        "window_hours": 2,
        "chance": 0.0417,
        "expected_net_per_mw": -1e-05,
        "ahead_mw": [[70123, 74210, 78001], [69000, 73555, 77010]],
        "later_mw": None,
        "sites": {"cheap": _site(40, True), "middle": _site(100, day == 3), "costly": _site(250, False)},
    }


path = Path(sys.argv[1])
path.unlink(missing_ok=True)
for day in (2, 3, 4):
    ledger.append(path, _call(day))
