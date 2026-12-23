import numpy as np
import pandas as pd
import pytest

from peakcall.correction import correct_by_month, fit_shift, shift_chance


def _days(chance: float, months: int) -> pd.DataFrame:
    index = pd.date_range("2025-01-01", periods=months, freq="MS").repeat(10)
    index = index + pd.to_timedelta(np.tile(np.arange(10), months), unit="D")
    is_peak = np.tile([True] + [False] * 9, months)
    return pd.DataFrame({"chance": chance, "is_peak": is_peak}, index=index)


def test_shift_by_hand() -> None:
    # Odds of 1 to 1 halved are 1 to 2.
    assert shift_chance(np.array([0.5]), np.log(0.5)) == pytest.approx([1 / 3])
    assert shift_chance(np.array([0.0, 1.0]), -2.0).tolist() == [0.0, 1.0]


def test_fitted_chances_add_up_to_the_peaks() -> None:
    chance = np.array([0.9, 0.6, 0.4, 0.1])
    assert shift_chance(chance, fit_shift(chance, peaks=1)).sum() == pytest.approx(1)


def test_learns_from_earlier_months_only() -> None:
    days = _days(chance=0.2, months=14)
    before = correct_by_month(days)
    days.loc["2026-02":, "is_peak"] = True
    pd.testing.assert_series_equal(before["chance"], correct_by_month(days)["chance"])


def test_leaves_the_first_year_alone_then_corrects() -> None:
    corrected = correct_by_month(_days(chance=0.2, months=13))["chance"]
    assert (corrected[:"2025-12"] == 0.2).all()
    assert corrected["2026-01":].to_numpy() == pytest.approx(0.1)
