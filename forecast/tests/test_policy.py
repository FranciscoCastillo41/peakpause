import numpy as np

from peakcall.policy import Site, decide, simple_rule, window_start


def test_window_covers_the_highest_two_hours() -> None:
    hours = np.full(24, 50.0)
    hours[[16, 17]] = [70.0, 69.0]
    assert window_start(hours) == 16
    hours[23] = 200.0
    assert window_start(hours) == 22


def test_pause_only_when_the_expected_saving_beats_the_cost() -> None:
    site = Site(peak_value_per_mw=6000, pause_cost_per_mwh=100)
    # 0.9 * 6000 * chance against 200: the line is at 3.7%.
    assert not decide(0.037, site).pause
    assert decide(0.038, site).pause
    assert decide(0.1, site).expected_net_per_mw == 340.0


def test_full_price_gpus_never_pause() -> None:
    assert not decide(1.0, Site(peak_value_per_mw=6260.84, pause_cost_per_mwh=2_850)).pause


def test_simple_rule_pauses_on_the_first_day() -> None:
    assert simple_rule(50_000, 0)
    assert not simple_rule(50_000, 60_000)
