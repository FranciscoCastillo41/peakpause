# peakpause

A daily **pause or run** call for Texas sites that can switch off for a couple of hours.

Texas is moving to sharing out the cost of its power lines by who is using electricity at the busiest moment of each month. A site that is off at that moment pays less. Nobody knows in advance which day it will be, and pausing costs money too. Each evening this project works out the chance that tomorrow holds the month's peak, and whether a pause is worth it.

**Status:** being built. No live calls have been logged yet.

## How it does on past data

A backtest over 45 months, January 2023 to November 2026. Each day used only what could be known the evening before. It asks what a site would have saved if today's rule and rate had applied all along: a pause is two hours, and one avoided monthly peak is worth $6,261 per MW at [Oncor's transmission rate from October 2026](https://texascommercialplans.com/daily-market-news/oncor-commercial-delivery-charges-october-4-2026-unified-tracker/).

| Cost of pausing | Method | Peaks caught | Hours paused a year | Net per MW a year |
|---|---|---|---|---|
| $40 per MWh | This forecast | 36 of 45 | 236 | $50,653 |
| | Best simple rule | 37 of 45 | 289 | $50,211 |
| $100 per MWh | This forecast | 34 of 45 | 163 | $40,445 |
| | Best simple rule | 37 of 45 | 289 | $32,867 |
| $250 per MWh | This forecast | 28 of 45 | 90 | $24,214 |
| | Best simple rule | 13 of 45 | 61 | $6,504 |

The simple rule pauses when tomorrow's forecast is close to the month's high so far. It got its best setting for each cost, picked with hindsight. So where pausing is cheap, the forecast adds nothing over the rule, and it helps more as pausing gets costlier. Every number is in [`reports/backtest.json`](reports/backtest.json).

What to keep in mind:

- The method was chosen while looking at these same months. Only the live record will be a fair test.
- It scores the hourly public number. The official peak is a half-hour that leaves out exports and storage charging.
- The chances are corrected. Raw, they added up to 61 peaks where there were 45. Each month's correction is learned from the months before it, starting after a year. That brings the total to 52, so it is still slightly too confident.
- December 2023 and January 2024 are missing because the archived weather forecasts have a gap.
- It treats the previous evening's demand and weather as fully known, and uses ERCOT's settled demand. Live, forecasts fill in the evening's remaining hours, and recent demand is preliminary.
- Texas adopted billing on 12 monthly peaks in December 2026. Utilities have until June 2027 to apply for rates that use it, so savings reach bills later.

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
2. A gradient-boosted model forecasts demand for the next six days.
3. A simulation replays a year of past forecast errors 4,000 times over the rest of the month, and counts how often tomorrow ends up highest. That chance is then lowered by the amount past chances were too high.
4. The call compares the expected saving with the cost of pausing, for three reference sites.
5. The call goes into a log where each entry carries the hash of the one before it, so later edits show. The checks also compare the log with the previous version, so dropping or altering an entry fails them. The time a call was pushed is the proof that it came before the window.

[`infra/`](infra/README.md) holds the setup for an Azure job that does this every evening and commits the call here. It is not switched on yet.

## Data

Demand data comes from the public reports of ERCOT, the Texas grid operator. This project isn't affiliated with or endorsed by ERCOT. Weather data by [Open-Meteo.com](https://open-meteo.com/), CC BY 4.0.

Advice only. Nothing here controls equipment at any site.
