from dataclasses import dataclass

import numpy as np

from peakcall.tables import Floats

WINDOW_HOURS = 2
# Rounded from window_hit_rate_on_peak_days in the backtest report.
WINDOW_HIT_RATE = 0.89
# Rounded from chance_shift in the backtest report. The raw chances add up to too many peaks.
CHANCE_SHIFT = -0.27


@dataclass(frozen=True)
class Site:
    peak_value_per_mw: float
    pause_cost_per_mwh: float

    @property
    def pause_cost_per_mw(self) -> float:
        return WINDOW_HOURS * self.pause_cost_per_mwh


def window_start(hourly_forecast: Floats) -> int:
    totals = np.convolve(hourly_forecast, np.ones(WINDOW_HOURS), mode="valid")
    return int(np.argmax(totals))


def ercot_rule_window_start(hourly_forecast: Floats) -> int:
    # Starting at the highest hour did best for this rule in the backtest, so the opponent gets that.
    return min(int(np.argmax(hourly_forecast)), len(hourly_forecast) - WINDOW_HOURS)


def expected_net_per_mw(peak_chance: float, site: Site) -> float:
    return peak_chance * WINDOW_HIT_RATE * site.peak_value_per_mw - site.pause_cost_per_mw


def should_pause(peak_chance: float, site: Site) -> bool:
    return expected_net_per_mw(peak_chance, site) > 0


def window_covers(window_start: int, window_hours: int, hour: int) -> bool:
    return window_start <= hour < window_start + window_hours


@dataclass(frozen=True)
class SimpleRule:
    """The comparison any site could run by itself, used as the baseline to beat."""

    closeness: float
    # Early in a month almost any day is its highest so far.
    first_day: int

    def __str__(self) -> str:
        return f"simple rule at {self.closeness:.0%} from day {self.first_day}"

    def pauses(self, day_of_month: int, forecast_peak: float, month_high: float) -> bool:
        return day_of_month >= self.first_day and forecast_peak >= self.closeness * month_high
