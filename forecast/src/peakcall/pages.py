import json
import shutil
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from peakcall import policy
from peakcall.forecasts import Assessment, Forecasts, assess
from peakcall.peak_day import LIKELY, likely_ranges
from peakcall.tables import Floats, daily_peak, values_on


def write(site: Path, scored: pd.DataFrame, forecasts: Forecasts, load: pd.DataFrame) -> None:
    """The replayed evenings, for the public page. The build bundles `src`, and visitors load `public`."""
    actual_peak = daily_peak(load)
    evenings = {
        f"{day:%Y-%m-%d}": _evening(assess(forecasts, actual_peak, day), forecasts, load)
        for day in pd.DatetimeIndex(scored.index)
    }
    months = site / "public" / "data" / "months"
    shutil.rmtree(months, ignore_errors=True)
    months.mkdir(parents=True)
    for month in sorted({day[:7] for day in evenings}):
        _write_json(months / f"{month}.json", {d: e for d, e in evenings.items() if d.startswith(month)})
    _write_json(months.parent / "record.json", _record(scored))
    policy_file = site / "src" / "data" / "policy.json"
    policy_file.parent.mkdir(parents=True, exist_ok=True)
    _write_json(policy_file, _policy(scored, evenings))


def _evening(found: Assessment, forecasts: Forecasts, load: pd.DataFrame) -> dict[str, Any]:
    day = found.outlook.day
    ahead, later = likely_ranges(found.outlook, found.past_runs, found.later_ratios)
    return {
        "forecast": _gigawatts(values_on(forecasts.hourly_evening_before, day)),
        "actual": _gigawatts(values_on(load, day)),
        "ahead": [_gigawatts(day_range) for day_range in ahead],
        "later": None if later is None else _gigawatts(later),
    }


def _policy(scored: pd.DataFrame, evenings: dict[str, Any]) -> dict[str, Any]:
    peaks = _gigawatts(scored["actual_peak"].to_numpy(np.float64))
    likely = [evening["ahead"][0] for evening in evenings.values()]
    landed = [low <= peak <= high for peak, (low, _, high) in zip(peaks, likely, strict=True)]
    return {
        "window_hours": policy.WINDOW_HOURS,
        "window_hit_rate": policy.WINDOW_HIT_RATE,
        "range_percent": LIKELY[-1] - LIKELY[0],
        "share_inside_range": round(float(np.mean(landed)), 3),
    }


def _record(scored: pd.DataFrame) -> dict[str, Any]:
    return {
        "date": [f"{day:%Y-%m-%d}" for day in pd.DatetimeIndex(scored.index)],
        "chance": scored["chance"].round(6).tolist(),
        "window_start": scored["window_start"].tolist(),
        "highest_hour": scored["highest_hour"].tolist(),
        "peak_mw": scored["actual_peak"].round().astype(int).tolist(),
        "ercot_forecast_mw": [None if np.isnan(peak) else round(peak) for peak in scored["ercot_peak"]],
        "ercot_window_held_peak": scored["ercot_in_window"].astype(int).tolist(),
    }


def _gigawatts(megawatts: Floats) -> list[float]:
    return [round(float(value) / 1000, 1) for value in megawatts]


def _write_json(path: Path, value: object) -> None:
    path.write_text(json.dumps(value, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
