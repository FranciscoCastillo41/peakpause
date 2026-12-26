# Recorded prices

ERCOT keeps its five-minute prices online for about five days and its list of full power lines for about eight, so the days the page replays are kept here.

| File | From ERCOT's public reports |
|---|---|
| `five_minute_prices.csv` | Load zone prices in dollars per MWh, one row for each price run, December 22 to 25, 2026, Central time |
| `palo_alto_titan_line.csv` | Each run on December 22 in which the line from Palo Alto to Titan was listed: its limit, what it would carry if one other line failed, and what the limit added to the price of power |

`uv run peakcall prices` and then `uv run peakcall now-page` turn them into `site/public/data/now.json`.
