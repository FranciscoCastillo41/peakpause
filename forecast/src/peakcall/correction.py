import numpy as np
import pandas as pd

from peakcall.tables import Floats

MIN_MONTHS = 12
WIDEST_SHIFT = 5.0
HALVINGS = 40


def shift_chance(chance: Floats, shift: float) -> Floats:
    """Move the log-odds by `shift`. Chances of exactly 0 and 1 stay put."""
    odds_factor = np.exp(shift)
    return chance * odds_factor / (1 - chance + chance * odds_factor)


def fit_shift(chance: Floats, peaks: int) -> float:
    """The shift that makes the chances add up to the number of peaks that happened."""
    low, high = -WIDEST_SHIFT, WIDEST_SHIFT
    for _ in range(HALVINGS):
        middle = (low + high) / 2
        if shift_chance(chance, middle).sum() > peaks:
            high = middle
        else:
            low = middle
    return (low + high) / 2


def correct_by_month(days: pd.DataFrame) -> pd.DataFrame:
    """Correct each month using only the months before it. The first year is left as it was."""
    month = pd.DatetimeIndex(days.index).to_period("M")
    corrected = days.copy()
    for current in month.unique()[MIN_MONTHS:]:
        earlier = days[month < current]
        shift = fit_shift(earlier["chance"].to_numpy(np.float64), int(earlier["is_peak"].sum()))
        in_month = month == current
        corrected.loc[in_month, "chance"] = shift_chance(days["chance"].to_numpy(np.float64)[in_month], shift)
    return corrected
