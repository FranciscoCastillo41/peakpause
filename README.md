# peakpause

A daily **pause or run** call for Texas sites that can switch off for a couple of hours.

Texas shares out the cost of its power lines by who is using electricity at the busiest moment of each month. A site that is off at that moment pays less. Nobody knows in advance which day it will be, and pausing costs money too. Each evening this project works out the chance that tomorrow holds the month's peak, and whether a pause is worth it.

**Status:** being built. No live calls have been logged yet.

## How it does on past data

A backtest over 45 months, January 2023 to November 2026. Each day used only what was known the evening before. A pause is two hours, and one avoided monthly peak is worth $6,261 per MW at Oncor's October 2026 transmission rate.

| Cost of pausing | Method | Peaks caught | Hours paused a year | Net per MW a year |
|---|---|---|---|---|
| $40 per MWh | This forecast | 41 of 45 | 241 | $58,831 |
| | Simple rule | 34 of 45 | 182 | $49,469 |
| $100 per MWh | This forecast | 40 of 45 | 164 | $50,356 |
| | Simple rule | 34 of 45 | 182 | $38,525 |
| $250 per MWh | This forecast | 32 of 45 | 93 | $30,093 |
| | Simple rule | 34 of 45 | 182 | $11,165 |

The simple rule pauses when tomorrow's forecast is at least 98% of the month's high so far. Every number is in [`reports/backtest.json`](reports/backtest.json).

What to keep in mind:

- The settings were chosen while looking at these same months. Only the live record will be a fair test.
- It scores the hourly public number. The official peak is a half-hour that leaves out exports and storage charging.
- When it is most confident it is still too confident. On the 21 days it gave more than a 40% chance, it said 56% on average and was right 33% of the time.
- December 2023 and January 2024 are missing because the archived weather forecasts have a gap.
- It assumes the evening's remaining hours of demand are known. Live, ERCOT's forecast fills them in.

## Run it

You need [uv](https://docs.astral.sh/uv/).

```sh
cd forecast
uv run peakcall fetch                    # public data, no account needed
uv run peakcall call                     # tomorrow's call, after 6 PM Central, printed only
uv run peakcall backtest --last 2026-11  # about 2 to 3 minutes
bash ../scripts/check.sh                 # every check a pull request must pass
```

## How it works

1. `fetch` downloads hourly demand and demand forecasts from ERCOT's public reports, and archived temperature forecasts for five cities.
2. A gradient-boosted model forecasts demand for the next seven days.
3. A simulation replays a year of past forecast errors 4,000 times over the rest of the month, and counts how often tomorrow ends up highest.
4. The call compares the expected saving with the cost of pausing, for three reference sites.
5. The call goes into a log where each entry carries the hash of the one before it, so later edits show. A call made after its window opens is refused.

## Data

Demand data comes from the public reports of ERCOT, the Texas grid operator. This project isn't affiliated with or endorsed by ERCOT. Weather data by [Open-Meteo.com](https://open-meteo.com/), CC BY 4.0.

Advice only. Nothing here controls equipment at any site.
