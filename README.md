# peakpause

A daily **pause or run** call for Texas sites that can switch off for a couple of hours.

Texas is moving to sharing out the cost of its power lines by who is using electricity at the busiest moment of each month. A site that is off at that moment pays less. Nobody knows in advance which day it will be, and pausing costs money too. Each evening this project works out the chance that tomorrow holds the month's peak, and whether a pause is worth it.

<a href="https://franciscocastillo41.github.io/peakpause/">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="docs/images/tomorrow-light.webp" />
    <img src="docs/images/tomorrow-dark.webp" alt="The call for August 24, 2026 in the backtest: switch off from 4 to 6 PM. A chart shows each day's demand against the month's high of 90.5 GW, with tomorrow likely between 87.1 and 94.5 GW." />
  </picture>
</a>

**[Open the page](https://franciscocastillo41.github.io/peakpause/)** to replay all 45 months, evening by evening, for your own site size and downtime cost. Its Now screen follows ERCOT's five-minute price and asks the other question: is it worth running right now? Your bill shows what the grid charge costs a site on today's four summer peaks and on the twelve that Texas is moving to.

**Status:** live since December 23, 2026. Each evening [a job on Azure](infra/README.md), or [its replacement on GitHub](.github/workflows/evening.yml), logs a call for the next day in [`ledger/calls.jsonl`](ledger/calls.jsonl). No month of live calls has been scored yet, so every result below is a backtest.

## How it does on past data

A backtest over 45 months, January 2023 to November 2026. Each day used only what could be known the evening before. It asks what a site would have saved if today's rule and rate had applied all along: a pause is two hours, and one avoided monthly peak is worth $6,261 per MW at [Oncor's transmission rate from October 2026](https://texascommercialplans.com/daily-market-news/oncor-commercial-delivery-charges-october-4-2026-unified-tracker/).

| Cost of pausing | Method | Peaks caught | Hours paused a year | Net per MW a year |
|---|---|---|---|---|
| $40 per MWh | This forecast | 39 of 45 | 222 | $56,238 |
| | ERCOT's forecast, best simple rule | 40 of 45 | 299 | $54,836 |
| $100 per MWh | This forecast | 37 of 45 | 158 | $45,987 |
| | ERCOT's forecast, best simple rule | 36 of 45 | 194 | $40,691 |
| $250 per MWh | This forecast | 34 of 45 | 90 | $34,365 |
| | ERCOT's forecast, best simple rule | 22 of 45 | 66 | $20,197 |

The opponent is the toughest simple one we know: take ERCOT's own free forecast and pause when it comes close to the month's high so far. It got its best threshold and first day of the month for each cost, and the best pause hours we tried, all picked with hindsight. At $40 and $100 the lead is small enough to be luck. At $250 it is larger than the luck of which months were drawn would explain, though both sides were tuned on these same months. Every number is in [`reports/backtest.json`](reports/backtest.json), along with the same rule on this project's own forecast.

What to keep in mind:

- The method was chosen while looking at these same months. Only the live record will be a fair test.
- ERCOT's forecast is still the better one for tomorrow's peak. It misses by 2.4% on average, this one by 2.8%. The gain comes from weighing the chance against the cost, not from a sharper forecast.
- It scores the hourly public number. The official peak is a half-hour that leaves out exports and storage charging.
- The chances are corrected. Raw, they added up to 56 peaks where there were 45. Each month's correction is learned from the months before it, starting after a year. That brings the total to 51, so it is still slightly too confident.
- ERCOT's past forecasts come from an archive kept by the US energy agency EIA. In December 2026 its values matched the report ERCOT publishes at 14:30 the day before. Earlier years are assumed to be the same version.
- December 2023 and January 2024 are missing because the archived weather forecasts have a gap.
- It treats the previous evening's demand and weather as fully known, and uses ERCOT's settled demand. Live, forecasts fill in the evening's remaining hours, and recent demand is preliminary.
- Texas adopted billing on 12 monthly peaks in December 2026. Utilities have until June 2027 to apply for rates that use it, so savings reach bills later. Until then, [Oncor's rules](https://interchange.puc.texas.gov/Documents/54817_28_1322201.PDF) (2023 copy, page 80) count only June to September: a pause in any other month saves nothing on this charge, and one summer peak is worth three times as much, because four peaks share the yearly bill instead of twelve.

## How it works

1. `fetch` downloads hourly demand and demand forecasts from ERCOT's public reports, archived temperature forecasts for five cities, and ERCOT's past day-ahead forecasts from EIA.
2. A gradient-boosted model forecasts demand for the next six days. For tomorrow it also sees ERCOT's own forecast from that afternoon.
3. A simulation replays a year of past forecast errors 4,000 times over the rest of the month, and counts how often tomorrow ends up highest. That chance is then lowered by the amount past chances were too high.
4. The call compares the expected saving with the cost of pausing, for three reference sites.
5. The call goes into a log where each entry carries the hash of the one before it, so later edits show. The checks also compare the log with the previous version, so dropping or altering an entry fails them. The time a call was pushed is the proof that it came before the window.

## Run it

You need [uv](https://docs.astral.sh/uv/) for the forecast. The page also needs Node 22 and [pnpm](https://pnpm.io/).

```sh
cd forecast
uv run peakcall fetch                    # public data, no account needed
uv run peakcall call                     # tomorrow's call, after 6 PM Central, printed only
uv run peakcall backtest --last 2026-11  # about 3 minutes, also refreshes the page's data
bash ../scripts/check.sh                 # every check on the forecast and the call log

cd ../site && pnpm install && pnpm dev   # the page
```

| Folder | What |
|---|---|
| `forecast/` | The model, the simulation, the call and its log (Python) |
| `site/` | The page (TypeScript, React) and [its standards](site/STANDARDS.md) |
| `agent/` | [The program](agent/README.md) that pauses a job for the call, and for a high price if you allow it (Rust) |
| `drill/` | [A test](drill/README.md) that breaks 800 copies of that program on purpose (Rust) |
| `train/` | The training job it pauses (Python, PyTorch) |
| `reader/` | [A reader](reader/README.md) that finds rates and rules in a power company's documents and shows the line. Not connected to the call (Python) |
| `prices/` | [The live prices](prices/README.md) for the page's Now screen, on Cloudflare (TypeScript) |
| `infra/` | The evening job on Azure (Bicep) |
| `ledger/` | Every live call, as logged the evening before |
| `reports/` | The backtest, as written by `peakcall backtest`, [the price rule's](agent/README.md#the-price-rule), and [the failure test's](drill/README.md#the-scores) |
| `docs/` | [Why it is built this way](docs/decisions.md) and [what is still missing](docs/known-gaps.md) |

## Data

Demand data comes from the public reports of ERCOT, the Texas grid operator. This project isn't affiliated with or endorsed by ERCOT. ERCOT's past forecasts come from the [U.S. Energy Information Administration](https://www.eia.gov/electricity/gridmonitor/). Weather data by [Open-Meteo.com](https://open-meteo.com/), CC BY 4.0.

The calls are advice. The only thing this project switches off is a job you start yourself through [the agent](agent/README.md).

## License

[Apache 2.0](LICENSE). The data keeps its owners' terms.
