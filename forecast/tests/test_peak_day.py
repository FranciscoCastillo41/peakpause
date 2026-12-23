import numpy as np
import pandas as pd
import pytest

from peakcall.peak_day import (
    Outlook,
    PastRuns,
    collect_past_runs,
    days_left_including,
    later_month_ratios,
    likely_ranges,
    simulate_peak_chance,
)

RNG = np.random.default_rng(3)
RUNS = PastRuns(surprise=RNG.normal(0, 0.05, (200, 6)), error=RNG.normal(0, 0.03, (200, 6)))
EARLIER = np.full(10, 1.0)


def _outlook(day: str, today: float, later: float, month_high: float) -> Outlook:
    ahead = min(6, days_left_including(pd.Timestamp(day)))
    return Outlook(pd.Timestamp(day), np.array([today] + [later] * (ahead - 1)), month_high, 60_000.0)


def test_days_left_counts_the_day_itself() -> None:
    assert days_left_including(pd.Timestamp("2027-02-28")) == 1
    assert days_left_including(pd.Timestamp("2027-02-01")) == 28


def test_a_day_far_above_everything_else_is_nearly_certain() -> None:
    assert simulate_peak_chance(_outlook("2027-01-10", 85_000, 55_000, 60_000), RUNS, EARLIER) > 0.99


def test_a_day_far_below_the_month_high_has_no_chance() -> None:
    assert simulate_peak_chance(_outlook("2027-01-10", 55_000, 55_000, 80_000), RUNS, EARLIER) == 0


def test_on_the_last_day_only_the_month_high_matters() -> None:
    chance = simulate_peak_chance(_outlook("2027-01-31", 60_000, 200_000, 60_000), RUNS, np.array([]))
    assert 0.3 < chance < 0.7


def test_six_equal_days_share_the_chance() -> None:
    # Forecasts level with recent demand, so the fitted tendency has nothing to correct.
    outlook = Outlook(pd.Timestamp("2027-01-26"), np.full(6, 60_000.0), 0.0, 60_000.0)
    chance = simulate_peak_chance(outlook, RUNS, np.array([]))
    assert chance == pytest.approx(1 / 6, abs=0.05)


def test_forecasts_that_ran_high_are_marked_down() -> None:
    surprise = np.random.default_rng(0).normal(0, 0.05, (200, 6))
    runs = PastRuns(surprise, error=-0.5 * surprise + np.random.default_rng(1).normal(0, 0.01, (200, 6)))
    outlook = _outlook("2027-01-31", 66_000, 0, 64_500)
    assert simulate_peak_chance(outlook, RUNS, np.array([])) > 0.6
    assert simulate_peak_chance(outlook, runs, np.array([])) < 0.1


def test_past_runs_line_up_each_forecast_with_its_day() -> None:
    days = pd.date_range("2026-01-01", periods=200)
    actual = pd.Series(np.linspace(50_000, 60_000, 200), index=days)
    # A forecast that is always 1% low, at every lead.
    forecast = pd.DataFrame({lead: actual / 1.01 for lead in range(1, 7)})
    runs = collect_past_runs(forecast, actual, days[-1] + pd.Timedelta(days=1))
    assert np.allclose(runs.error, np.log(1.01))
    assert len(runs.error) == 200 - 7 - 5
    # Demand rises, so the further ahead the forecast, the more it stands above the week before it.
    assert (np.diff(runs.surprise, axis=1) > 0).all()


def test_too_little_history_is_an_error() -> None:
    days = pd.date_range("2026-01-01", periods=60)
    flat = pd.Series(50_000.0, index=days)
    with pytest.raises(ValueError, match="need 90"):
        collect_past_runs(pd.DataFrame({lead: flat for lead in range(1, 7)}), flat, days[-1])


def test_rest_of_month_uses_only_earlier_years() -> None:
    days = pd.date_range("2024-01-01", "2027-01-09")
    actual = pd.Series(50_000.0, index=days)
    actual.loc["2025-01-25"] = 75_000.0
    ratios = later_month_ratios(actual, pd.Timestamp("2027-01-10"))
    assert set(np.round(ratios, 3)) == {1.0, 1.5}
    assert later_month_ratios(actual, pd.Timestamp("2027-01-28")).size == 0


def test_likely_ranges_hold_eight_in_ten_outcomes_around_the_forecast() -> None:
    outlook = _outlook("2027-01-10", 60_000, 60_000, 70_000)
    ahead, later = likely_ranges(outlook, RUNS, np.linspace(1.0, 1.2, 101))
    outcomes = 60_000 * np.exp(RUNS.error[:, 0])
    low, middle, high = ahead[0]
    assert np.mean((outcomes >= low) & (outcomes <= high)) == pytest.approx(0.8, abs=0.05)
    assert low < middle < high
    assert len(ahead) == 6
    assert later is not None
    assert later.tolist() == pytest.approx([61_200, 66_000, 70_800])


def test_no_range_for_later_days_when_the_forecast_reaches_the_end_of_the_month() -> None:
    ahead, later = likely_ranges(_outlook("2027-01-30", 60_000, 60_000, 0), RUNS, np.array([]))
    assert (len(ahead), later) == (2, None)
