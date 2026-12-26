import argparse
import json
import logging
import os
import sys
from pathlib import Path
from typing import Any

import pandas as pd

from peakcall import backtest, evening, ledger, live, now_page, pages, price_history, store, watch
from peakcall.correction import correct_by_month
from peakcall.fetch import fetch_all, fetch_daily_actuals, fetch_yearly_prices
from peakcall.publish import LogStore
from peakcall.score import score_month
from peakcall.tables import ZONE, daily_peak, day_by_hour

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

    nightly = commands.add_parser("evening", help="fetch, make tomorrow's call and publish it to GitHub")
    nightly.set_defaults(run=_evening)

    watcher = commands.add_parser("watch", help="fail if tomorrow's call is missing or forecasts drift")
    watcher.set_defaults(run=_watch)

    commands.add_parser("verify", help="check that the log is intact").set_defaults(run=_verify)

    score = commands.add_parser("score", help="score a finished month")
    score.add_argument("month", type=pd.Period, help="such as 2027-02")
    score.set_defaults(run=_score)

    replay = commands.add_parser("backtest", help="replay past months and write a report")
    replay.add_argument("--first", type=pd.Period, default=pd.Period("2023-01"))
    replay.add_argument("--last", type=pd.Period, required=True, help="last finished month")
    replay.add_argument("--out", type=Path, default=Path("../reports/backtest.json"))
    replay.add_argument("--site", type=Path, default=Path("../site"))
    replay.set_defaults(run=_backtest)

    prices = commands.add_parser("prices", help="write settled prices and past calls for the agent's replay")
    prices.add_argument("--record", type=Path, default=Path("../site/public/data/record.json"))
    prices.set_defaults(run=_prices)

    now = commands.add_parser("now-page", help="write the days the page's Now screen replays, after `prices`")
    now.add_argument("--recorded", type=Path, default=Path("recorded"))
    now.add_argument("--reports", type=Path, default=Path("../reports"))
    now.add_argument("--out", type=Path, default=Path("../site/public/data/now.json"))
    now.set_defaults(run=_now_page)
    return parser.parse_args()


def _fetch(args: argparse.Namespace) -> None:
    fetch_all(args.data)


def _call(args: argparse.Namespace) -> None:
    call = _call_tomorrow(args.data)
    _print(ledger.append(args.ledger, call) if args.log else call)


def _call_tomorrow(data: Path) -> dict[str, Any]:
    demand, weather = store.load_demand(data), store.load_weather(data)
    return live.call_tomorrow(demand, weather, pd.Timestamp.now(ZONE), PEAK_VALUE_PER_MW)


def _evening(args: argparse.Namespace) -> None:
    def fetch_and_call() -> dict[str, Any]:
        fetch_all(args.data)
        return _call_tomorrow(args.data)

    github = LogStore(os.environ["GITHUB_REPOSITORY"], os.environ["GITHUB_TOKEN"])
    evening.publish_call(github, args.ledger, pd.Timestamp.now(ZONE), fetch_and_call)


def _watch(args: argparse.Namespace) -> None:
    calls = [entry["call"] for entry in ledger.read(args.ledger)]
    watch.check_call_is_out(calls, pd.Timestamp.now(ZONE))
    fetch_daily_actuals(args.data)
    watch.check_for_drift(calls, daily_peak(day_by_hour(store.load_daily_actuals(args.data))))


def _verify(args: argparse.Namespace) -> None:
    entries = ledger.read(args.ledger)
    _print({"calls": len(entries), "latest_hash": entries[-1]["hash"] if entries else None})


def _score(args: argparse.Namespace) -> None:
    calls = [entry["call"] for entry in ledger.read(args.ledger)]
    load = day_by_hour(store.load_history(args.data))
    _print([score_month(calls, load, args.month, site) for site in live.REFERENCE_SITES])


def _backtest(args: argparse.Namespace) -> None:
    inputs = store.build_inputs(
        store.load_history(args.data), store.load_weather(args.data), store.load_ercot_day_ahead(args.data)
    )
    forecasts = backtest.walk_forward(inputs, args.last)
    raw = backtest.replay(forecasts, inputs.load, backtest.FIRST_REPLAY_MONTH, args.last)
    scored = backtest.add_ercot_forecast(correct_by_month(raw)[args.first.start_time :], inputs.ercot)
    correction = {
        "chance_shift": backtest.chance_shift(raw),
        "peaks_expected_uncorrected": round(float(raw.loc[scored.index, "chance"].sum()), 1),
    }
    report = correction | backtest.summarise(scored, PEAK_VALUE_PER_MW)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    pages.write(args.site, scored, forecasts, inputs.load)
    _print(report)


def _prices(args: argparse.Namespace) -> None:
    fetch_yearly_prices(args.data)
    target = args.data / "quarter_hours.csv"
    price_history.write(store.load_prices(args.data), args.record, target, PEAK_VALUE_PER_MW)


def _now_page(args: argparse.Namespace) -> None:
    now_page.write(args.recorded, args.data / "quarter_hours.csv", args.ledger, args.reports, args.out)


def _print(value: object) -> None:
    sys.stdout.write(json.dumps(value, indent=2) + "\n")
