"""Hourly demand forecast for the next seven days, from recent demand and forecast temperature."""

from dataclasses import dataclass

import numpy as np
import pandas as pd
from pandas.tseries.holiday import USFederalHolidayCalendar
from sklearn.ensemble import HistGradientBoostingRegressor

LEADS = range(1, 8)
FEATURES = [
    "temp", "temp_week", "last_load", "last_temp", "hour", "weekday", "day_of_year", "holiday",
    "lead", "temp_mean", "temp_max", "temp_min", "temp_change",
]  # fmt: skip


@dataclass(frozen=True)
class Inputs:
    """Everything the model may look at, as day-by-hour tables.

    `temps[0]` is the best estimate of what the temperature was. `temps[k]` is the temperature as
    forecast k days ahead.
    """

    load: pd.DataFrame
    temps: dict[int, pd.DataFrame]


def _long(table: pd.DataFrame) -> pd.Series:
    return table.stack(future_stack=True)  # pyright: ignore[reportReturnType]


def features(inputs: Inputs, lead: int) -> pd.DataFrame:
    """One row per target day and hour, using only what is known `lead` days before the target day.

    `base` is average demand over the last known week. The model predicts the ratio to it, so growth
    in demand does not push it outside what it has seen.
    """
    temp = inputs.temps[lead]
    # One shared calendar, so shifting carries the last known days onto days that have not happened yet.
    days = temp.index.union(inputs.load.index).union(inputs.temps[0].index)
    load, actual_temp = inputs.load.reindex(days), inputs.temps[0].reindex(days)
    base = load.rolling(7).mean().shift(lead)
    out = pd.DataFrame({"temp": _long(temp)})
    out["base"] = _long(base.reindex(temp.index))
    out["temp_week"] = _long(actual_temp.rolling(7).mean().shift(lead).reindex(temp.index))
    out["last_load"] = _long(load.shift(lead).reindex(temp.index)) / out["base"] - 1
    out["last_temp"] = _long(actual_temp.shift(lead).reindex(temp.index))
    day = pd.DatetimeIndex(out.index.get_level_values(0))
    out["hour"] = out.index.get_level_values(1)
    out["weekday"] = day.day_of_week
    out["day_of_year"] = day.day_of_year
    holidays = USFederalHolidayCalendar().holidays(day.min(), day.max())
    out["holiday"] = day.isin(holidays).astype(int)
    out["lead"] = lead
    out["temp_mean"] = temp.mean(axis=1).reindex(day).to_numpy()
    out["temp_max"] = temp.max(axis=1).reindex(day).to_numpy()
    out["temp_min"] = temp.min(axis=1).reindex(day).to_numpy()
    out["temp_change"] = out["temp"] - out["temp_week"]
    out["ratio"] = _long(load.reindex(temp.index)) / out["base"] - 1
    return out


def all_features(inputs: Inputs) -> pd.DataFrame:
    """Rows for every lead, without the ones that miss an input. `ratio` may still be empty."""
    rows = pd.concat([features(inputs, lead) for lead in LEADS])
    return rows.dropna(subset=["temp", "base", "temp_week", "last_load", "last_temp"])


def fit(rows: pd.DataFrame) -> HistGradientBoostingRegressor:
    """Train on rows whose outcome is known."""
    known = rows.dropna(subset=["ratio"])
    model = HistGradientBoostingRegressor(
        max_iter=250, learning_rate=0.07, max_leaf_nodes=31, l2_regularization=1.0, random_state=0
    )
    return model.fit(known[FEATURES], known["ratio"])


def predict(model: HistGradientBoostingRegressor, rows: pd.DataFrame) -> pd.DataFrame:
    """Forecast demand in MW, with columns day, hour, lead and load."""
    load = rows["base"].to_numpy() * (1 + np.asarray(model.predict(rows[FEATURES])))
    day, hour = rows.index.get_level_values(0), rows.index.get_level_values(1)
    return pd.DataFrame({"day": day, "hour": hour, "lead": rows["lead"].to_numpy(), "load": load})
