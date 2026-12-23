from dataclasses import replace

import numpy as np
import pandas as pd
import pytest

from peakcall.load_model import Inputs


@pytest.fixture(scope="session")
def grid() -> Inputs:
    """A made-up grid: demand follows temperature, with seasons, weather spells and a daily shape."""
    rng = np.random.default_rng(7)
    days = pd.date_range("2022-01-01", "2023-08-31")
    spell = pd.Series(rng.normal(0, 4, len(days))).ewm(span=5).mean().to_numpy() * 2
    season = 20 - 12 * np.cos(2 * np.pi * days.day_of_year.to_numpy() / 365.25)
    shape = 5 * np.sin((np.arange(24) - 9) * np.pi / 12)
    actual = (season + spell)[:, None] + shape
    load = 40_000 + 60 * (actual - 18) ** 2 + 4_000 * np.sin((np.arange(24) - 10) * np.pi / 12)
    load += rng.normal(0, 300, load.shape)

    def table(values: np.ndarray) -> pd.DataFrame:
        return pd.DataFrame(values, index=days, columns=range(24))

    temps = {0: table(actual)}
    for lead in range(1, 8):
        temps[lead] = table(actual + rng.normal(0, 0.4 * lead, (len(days), 1)))
    return Inputs(table(load), temps)


@pytest.fixture(scope="session")
def grid_with_ercot(grid: Inputs) -> Inputs:
    error = np.random.default_rng(8).normal(0, 900, (len(grid.load), 1))
    return replace(grid, ercot=grid.load + error)
