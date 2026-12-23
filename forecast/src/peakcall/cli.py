"""Command line: fetch data, replay the past, make tomorrow's call, check and score the log."""

import argparse
import json
import logging
import sys
from pathlib import Path

import pandas as pd

from peakcall import backtest, fetch, ledger, live, score, store
from peakcall.tables import ZONE

PEAK_VALUE_PER_MW = 6260.84
"""Oncor's transmission-voltage charge from 2026-10-04, $6.260839 per kW per month. One monthly peak."""


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="peakcall", description=__doc__)
    parser.add_argument("--data", type=Path, default=Path("../data"), help="folder for downloaded data")
    parser.add_argument("--ledger", type=Path, default=Path("../ledger/calls.jsonl"), help="the call log")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("fetch", help="download or refresh the public data")
    replay = commands.add_parser("backtest", help="replay past months and write a report")
    replay.add_argument("--out", type=Path, default=Path("../reports/backtest.json"))
    replay.add_argument("--first", default="2023-01")
    replay.add_argument("--last", required=True, help="last finished month, such as 2026-11")
    call = commands.add_parser("call", help="make tomorrow's call")
    call.add_argument("--log", action="store_true", help="add it to the log; without this it is only printed")
    commands.add_parser("verify", help="check that the log is intact")
    scoring = commands.add_parser("score", help="score a finished month")
    scoring.add_argument("month", help="such as 2027-02")
    return parser


def main() -> None:
    """Run one command. Any failure ends with a non-zero exit code and no call."""
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s", stream=sys.stderr)
    args = _parser().parse_args()
    match args.command:
        case "fetch":
            fetch.everything(args.data)
        case "backtest":
            _backtest(args.data, args.first, args.last, args.out)
        case "call":
            now = pd.Timestamp.now(ZONE)
            call = live.tomorrow(store.demand(args.data), store.weather(args.data), now, PEAK_VALUE_PER_MW)
            _print(ledger.append(args.ledger, call) if args.log else call)
        case "verify":
            entries = ledger.read(args.ledger)
            _print({"calls": len(entries), "latest_hash": entries[-1]["hash"] if entries else None})
        case _:
            entries, period = ledger.read(args.ledger), pd.Period(args.month, "M")
            load = store.inputs(store.history(args.data), store.weather(args.data)).load
            _print([score.month(entries, load, period, site) for site in live.SITES])


def _backtest(data: Path, first: str, last: str, out: Path) -> None:
    inputs = store.inputs(store.history(data), store.weather(data))
    forecasts = backtest.walk_forward(inputs, pd.Period(last, "M").end_time)
    report = backtest.summary(backtest.replay(forecasts, inputs.load, first, last), PEAK_VALUE_PER_MW)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    _print(report)


def _print(value: object) -> None:
    sys.stdout.write(json.dumps(value, indent=2) + "\n")
