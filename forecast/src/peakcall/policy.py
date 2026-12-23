from dataclasses import dataclass

import numpy as np

from peakcall.tables import Floats

WINDOW_HOURS = 2
# The backtest reports the measured share as window_hit_rate_on_peak_days.
WINDOW_HIT_RATE = 0.9
# The best setting at $40 and $100 per MWh in the backtest, so the live baseline is a tough one.
RULE_CLOSENESS = 0.96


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


def expected_net_per_mw(peak_chance: float, site: Site) -> float:
    return peak_chance * WINDOW_HIT_RATE * site.peak_value_per_mw - site.pause_cost_per_mw


def should_pause(peak_chance: float, site: Site) -> bool:
    return expected_net_per_mw(peak_chance, site) > 0


def simple_rule_pauses(forecast_peak: float, month_high: float) -> bool:
    """The comparison any site could run by itself, used as the baseline to beat."""
    return forecast_peak >= RULE_CLOSENESS * month_high
