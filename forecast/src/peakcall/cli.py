import argparse
import json
import logging
import sys
from pathlib import Path

import pandas as pd

from peakcall import backtest, ledger, live, store
from peakcall.correction import correct_by_month
from peakcall.fetch import fetch_all
from peakcall.score import score_month
from peakcall.tables import ZONE, day_by_hour

# Oncor's transmission-voltage charge from 2026-10-04, $6.260839 per kW per month, from
# https://texascommercialplans.com/daily-market-news/oncor-commercial-delivery-charges-october-4-2026-unified-tracker/
PEAK_VALUE_PER_MW = 6260.84


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s", stream=sys.stderr)
    args = _parse_args()
    args.run(args)


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="peakcall")
    parser.add_argument("--data", type=Path, default=Path("../data"))
    parser.add_argument("--ledger", type=Path, default=Path("../ledger/calls.jsonl"))
    commands = parser.add_subparsers(required=True)

    fetch = commands.add_parser("fetch", help="download or refresh the public data")
    fetch.set_defaults(run=_fetch)

    call = commands.add_parser("call", help="make tomorrow's call")
    call.add_argument("--log", action="store_true", help="add it to the log instead of only printing it")
    call.set_defaults(run=_call)

    commands.add_parser("verify", help="check that the log is intact").set_defaults(run=_verify)

    score = commands.add_parser("score", help="score a finished month")
    score.add_argument("month", type=pd.Period, help="such as 2027-02")
    score.set_defaults(run=_score)

    replay = commands.add_parser("backtest", help="replay past months and write a report")
    replay.add_argument("--first", type=pd.Period, default=pd.Period("2023-01"))
    replay.add_argument("--last", type=pd.Period, required=True, help="last finished month")
    replay.add_argument("--out", type=Path, default=Path("../reports/backtest.json"))
    replay.set_defaults(run=_backtest)
    return parser.parse_args()


def _fetch(args: argparse.Namespace) -> None:
    fetch_all(args.data)


def _call(args: argparse.Namespace) -> None:
    demand, weather = store.load_demand(args.data), store.load_weather(args.data)
    call = live.call_tomorrow(demand, weather, pd.Timestamp.now(ZONE), PEAK_VALUE_PER_MW)
    _print(ledger.append(args.ledger, call) if args.log else call)


def _verify(args: argparse.Namespace) -> None:
    entries = ledger.read(args.ledger)
    _print({"calls": len(entries), "latest_hash": entries[-1]["hash"] if entries else None})


def _score(args: argparse.Namespace) -> None:
    calls = [entry["call"] for entry in ledger.read(args.ledger)]
    load = day_by_hour(store.load_history(args.data))
    _print([score_month(calls, load, args.month, site) for site in live.REFERENCE_SITES])


def _backtest(args: argparse.Namespace) -> None:
    inputs = store.build_inputs(store.load_history(args.data), store.load_weather(args.data))
    forecasts = backtest.walk_forward(inputs, args.last)
    raw = backtest.replay(forecasts, inputs.load, backtest.FIRST_REPLAY_MONTH, args.last)
    scored = correct_by_month(raw)[args.first.start_time :]
    correction = {
        "chance_shift": backtest.chance_shift(raw),
        "peaks_expected_uncorrected": round(float(raw.loc[scored.index, "chance"].sum()), 1),
    }
    report = correction | backtest.summarise(scored, PEAK_VALUE_PER_MW)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    _print(report)


def _print(value: object) -> None:
    sys.stdout.write(json.dumps(value, indent=2) + "\n")
