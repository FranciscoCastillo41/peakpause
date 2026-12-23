"""Turn the chance of a monthly peak into a pause or a run, in dollars."""

from dataclasses import dataclass

import numpy as np

from peakcall.tables import Floats

WINDOW_HOURS = 2
TIMING_HIT_RATE = 0.9
"""Share of peak days on which the window held the peak hour. The backtest reports the measured rate."""

RULE_CLOSENESS = 0.98
"""The simple rule pauses when tomorrow's forecast is at least this share of the month's high so far."""


@dataclass(frozen=True)
class Site:
    """What a pause is worth to one megawatt of load, and what it costs."""

    peak_value_per_mw: float
    """Dollars saved per MW for being off during one monthly peak."""
    pause_cost_per_mwh: float
    """Dollars lost for each MWh not used."""


@dataclass(frozen=True)
class Decision:
    """The call for one site."""

    pause: bool
    expected_net_per_mw: float
    """Expected dollars per MW from pausing. Positive means pause."""


def window_start(hourly_forecast: Floats) -> int:
    """First hour of the consecutive window with the highest forecast demand. Takes one value per hour."""
    totals = np.convolve(hourly_forecast, np.ones(WINDOW_HOURS), mode="valid")
    return int(np.argmax(totals))


def decide(chance: float, site: Site) -> Decision:
    """Pause when the expected saving is larger than the cost of the paused hours."""
    net = chance * TIMING_HIT_RATE * site.peak_value_per_mw - WINDOW_HOURS * site.pause_cost_per_mwh
    return Decision(pause=net > 0, expected_net_per_mw=round(net, 2))


def simple_rule(forecast_peak: float, month_high: float) -> bool:
    """The comparison a site could run by itself, with no model of the rest of the month."""
    return forecast_peak >= RULE_CLOSENESS * month_high
