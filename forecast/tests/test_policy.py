import json
from pathlib import Path

import numpy as np
import pytest

from peakcall import policy
from peakcall.policy import Site, expected_net_per_mw, should_pause, simple_rule_pauses, window_start


def test_window_covers_the_highest_two_hours() -> None:
    hours = np.full(24, 50.0)
    hours[[16, 17]] = [70.0, 69.0]
    assert window_start(hours) == 16
    hours[23] = 200.0
    assert window_start(hours) == 22


def test_pause_only_when_the_expected_saving_beats_the_cost() -> None:
    site = Site(peak_value_per_mw=6000, pause_cost_per_mwh=100)
    # Break-even is 200 / (0.85 * 6000), a chance of 3.9%.
    assert not should_pause(0.039, site)
    assert should_pause(0.040, site)
    assert expected_net_per_mw(0.1, site) == pytest.approx(310)


def test_full_price_gpus_never_pause() -> None:
    assert not should_pause(1.0, Site(peak_value_per_mw=6260.84, pause_cost_per_mwh=2_850))


def test_simple_rule_pauses_on_the_first_day() -> None:
    assert simple_rule_pauses(50_000, month_high=0, closeness=0.96)
    assert not simple_rule_pauses(50_000, month_high=60_000, closeness=0.96)


def test_settings_match_the_backtest_report() -> None:
    report = json.loads((Path(__file__).parents[2] / "reports/backtest.json").read_text(encoding="utf-8"))
    assert pytest.approx(report["chance_shift"], abs=0.01) == policy.CHANCE_SHIFT
    assert pytest.approx(report["window_hit_rate_on_peak_days"], abs=0.01) == policy.WINDOW_HIT_RATE
