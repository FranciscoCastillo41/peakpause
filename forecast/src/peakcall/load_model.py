from dataclasses import dataclass, field

import numpy as np
import pandas as pd
from pandas.tseries.holiday import USFederalHolidayCalendar
from sklearn.ensemble import HistGradientBoostingRegressor

FORECAST_DAYS = 6
LEADS = range(1, FORECAST_DAYS + 1)
WEATHER_FEATURES = ["temp", "temp_week", "last_temp", "temp_mean", "temp_max", "temp_min", "temp_change"]
CALENDAR_FEATURES = ["hour", "weekday", "day_of_year", "holiday"]
ALWAYS_KNOWN = [*WEATHER_FEATURES, *CALENDAR_FEATURES, "last_load", "lead"]
FEATURES = [*ALWAYS_KNOWN, "ercot"]


@dataclass(frozen=True)
class Inputs:
    """Day-by-hour tables. `temps[0]` is measured weather, `temps[k]` the forecast made for k days ahead.

    `ercot` is ERCOT's own demand forecast, published the afternoon before each day.
    """

    load: pd.DataFrame
    temps: dict[int, pd.DataFrame]
    ercot: pd.DataFrame = field(default_factory=lambda: pd.DataFrame(columns=range(24), dtype=float))


def build_rows(inputs: Inputs) -> pd.DataFrame:
    rows = pd.concat([_rows_for_lead(inputs, lead) for lead in LEADS])
    return rows.dropna(subset=["base", *ALWAYS_KNOWN])


def fit(rows: pd.DataFrame) -> HistGradientBoostingRegressor:
    known = rows.dropna(subset=["ratio"])
    model = HistGradientBoostingRegressor(
        max_iter=250, learning_rate=0.07, max_leaf_nodes=31, l2_regularization=1.0, random_state=0
    )
    return model.fit(known[FEATURES], known["ratio"])


def predict(model: HistGradientBoostingRegressor, rows: pd.DataFrame) -> pd.DataFrame:
    load = rows["base"].to_numpy() * (1 + np.asarray(model.predict(rows[FEATURES])))
    day, hour = rows.index.get_level_values(0), rows.index.get_level_values(1)
    return pd.DataFrame({"day": day, "hour": hour, "lead": rows["lead"].to_numpy(), "load": load})


def _rows_for_lead(inputs: Inputs, lead: int) -> pd.DataFrame:
    forecast = inputs.temps[lead]
    # One shared calendar, so that shifting carries known days onto days that have not happened yet.
    calendar = forecast.index.union(inputs.load.index).union(inputs.temps[0].index)
    load, measured = inputs.load.reindex(calendar), inputs.temps[0].reindex(calendar)

    def last_known(table: pd.DataFrame) -> pd.Series:
        return _by_day_and_hour(table.shift(lead).reindex(forecast.index))

    rows = pd.DataFrame({"temp": _by_day_and_hour(forecast), "base": last_known(load.rolling(7).mean())})
    rows["last_load"] = last_known(load) / rows["base"] - 1
    rows["last_temp"] = last_known(measured)
    rows["temp_week"] = last_known(measured.rolling(7).mean())
    rows["temp_change"] = rows["temp"] - rows["temp_week"]
    rows["lead"] = lead
    # Only tomorrow's forecast is archived. The model takes the empty column as "not known" for later days.
    ercot = inputs.ercot.reindex(forecast.index if lead == 1 else [])
    rows["ercot"] = _by_day_and_hour(ercot) / rows["base"] - 1
    _add_day_features(rows, forecast)
    # Predicting a ratio to recent demand lets the model follow growth beyond what it was trained on.
    rows["ratio"] = _by_day_and_hour(load.reindex(forecast.index)) / rows["base"] - 1
    return rows


def _add_day_features(rows: pd.DataFrame, forecast: pd.DataFrame) -> None:
    day = pd.DatetimeIndex(rows.index.get_level_values(0))
    rows["hour"] = rows.index.get_level_values(1)
    rows["weekday"] = day.day_of_week
    rows["day_of_year"] = day.day_of_year
    rows["holiday"] = day.isin(USFederalHolidayCalendar().holidays(day.min(), day.max())).astype(int)
    rows["temp_mean"] = forecast.mean(axis=1).reindex(day).to_numpy()
    rows["temp_max"] = forecast.max(axis=1).reindex(day).to_numpy()
    rows["temp_min"] = forecast.min(axis=1).reindex(day).to_numpy()


def _by_day_and_hour(table: pd.DataFrame) -> pd.Series:
    return table.stack(future_stack=True)  # pyright: ignore[reportReturnType]
