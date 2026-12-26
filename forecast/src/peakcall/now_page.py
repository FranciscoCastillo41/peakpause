"""The recorded days, their calls and the price history that the page's Now screen replays."""

import json
from pathlib import Path
from typing import Any

import pandas as pd

ZONES = ["west", "north", "south", "houston"]
EARNS_PER_MWH = [40, 100, 250]
FIRST_YEAR_SHOWN = 2023
# The replayed days come after the last one, so the history can't contain their own jumps.
HISTORY = ("2025-01-01", "2026-11-30")
QUARTERS_IN_A_DAY = 96
# The evening of the last replayed day already had a call for the next one.
LAST_CALL = "2026-12-26"
# ERCOT lists an hour's full lines about five minutes after the hour.
LINE_LIST_DELAY = pd.Timedelta(hours=1, minutes=5)


def write(recorded: Path, quarter_hours: Path, ledger: Path, reports: Path, target: Path) -> None:
    prices = pd.read_csv(recorded / "five_minute_prices.csv", index_col="run_at", parse_dates=True)
    page = {
        "days": {
            day: _runs(rows)
            for day, rows in prices.groupby(pd.DatetimeIndex(prices.index).strftime("%Y-%m-%d"))
        },
        "calls": _calls(ledger),
        "fullLine": _full_line(pd.read_csv(recorded / "palo_alto_titan_line.csv", parse_dates=["run_at"])),
        "jumps": count_jumps(pd.read_csv(quarter_hours, usecols=["day", *ZONES])),
        "past": _past_years(reports / "prices.jsonl"),
    }
    target.write_text(json.dumps(page, separators=(",", ":")) + "\n", encoding="utf-8")


def _runs(rows: pd.DataFrame) -> list[list[float]]:
    return [
        [_second_of_day(at), *prices]
        for at, prices in zip(rows.index, rows[ZONES].to_numpy().tolist(), strict=True)
    ]


def _second_of_day(at: pd.Timestamp) -> int:
    return int((at - at.normalize()).total_seconds())


def _calls(ledger: Path) -> dict[str, Any]:
    calls = [json.loads(line)["call"] for line in ledger.read_text(encoding="utf-8").splitlines()]
    return {
        call["day"]: {
            "chance": call["chance"],
            "madeAt": call["made_at"],
            "start": call["window_start"],
            "hours": call["window_hours"],
            "peakValue": call["peak_value_per_mw"],
            "pausesAt": [
                site["pause_cost_per_mwh"] for site in call["sites"].values() if site["pause"]["forecast"]
            ],
        }
        for call in calls
        if call["day"] <= LAST_CALL
    }


def _full_line(runs: pd.DataFrame) -> dict[str, Any]:
    full = runs[runs["shadow_price"] > 0]
    first = full["run_at"].iloc[0]
    after = runs.loc[runs["run_at"] > full["run_at"].iloc[-1], "run_at"].iloc[0]
    return {
        "day": f"{first:%Y-%m-%d}",
        "from": _second_of_day(first),
        "to": _second_of_day(after),
        "listedAt": _second_of_day(first.floor("h") + LINE_LIST_DELAY),
        "limit": round(full["limit_mw"].mean()),
        "over": round((full["flow_mw"] - full["limit_mw"]).max(), 1),
    }


def count_jumps(quarters: pd.DataFrame) -> dict[str, list[int]]:
    """How many jumps above each price lasted one quarter hour, two, three, and so on up to a day."""
    quarters = quarters[quarters["day"].between(*HISTORY)]
    lengths = pd.RangeIndex(1, QUARTERS_IN_A_DAY + 1)
    counts: dict[str, list[int]] = {}
    for zone in ZONES:
        for earns in EARNS_PER_MWH:
            high = quarters[zone] > earns
            jumps = high[high].groupby((~high).cumsum()[high]).size().clip(upper=QUARTERS_IN_A_DAY)
            counts[f"{zone}{earns}"] = jumps.value_counts().reindex(lengths, fill_value=0).tolist()
    return counts


def _past_years(report: Path) -> list[dict[str, Any]]:
    rows = [json.loads(line) for line in report.read_text(encoding="utf-8").splitlines()]
    return [
        {
            "zone": row["zone"],
            "earns": row["earns_per_mwh"],
            "restart": row["restart_cost_per_mw"],
            "year": row["year"],
            "call": _net(row["days_with_call"]["evening_call"]),
            "rule": _net(row["days_with_call"]["price_rule"]),
            "both": _net(row["days_with_call"]["off_if_either_says_so"]),
        }
        for row in rows
        if row["year"] >= FIRST_YEAR_SHOWN
    ]


def _net(saving: dict[str, int]) -> int:
    return saving["energy_dollars"] + saving["peak_dollars"] - saving["restart_dollars"]
