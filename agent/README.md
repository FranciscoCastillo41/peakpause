# The agent

A small Rust program that runs a job on your machine and stops it for the hours of the evening call. It follows fixed rules. There is no AI in it.

1. Every 15 minutes it fetches the public [call log](../forecast/src/peakcall/ledger.py) and checks its hash chain.
2. Two minutes before a pause it asks the job to stop. The job saves its place and leaves. If it is still there when the window opens, it is killed.
3. When the window closes it starts the same command again, and the job continues.
4. Every start, stop and crash goes into `events.jsonl`, with the average power on an Apple silicon Mac.

If there is no call, or the log can't be fetched or trusted, the job keeps running and the log says so.

## Try it on a Mac

You need [Rust](https://rustup.rs/) and [uv](https://docs.astral.sh/uv/). The job is a small language model that learns to predict the next byte of a text.

```sh
(cd agent && cargo build --release)
(cd train && uv sync)
mkdir -p data
curl -o data/shakespeare.txt https://raw.githubusercontent.com/karpathy/char-rnn/master/data/tinyshakespeare/input.txt

caffeinate -i agent/target/release/peakpause-agent --site middle --state-dir data/agent -- \
  train/.venv/bin/peakpause-train --data data/shakespeare.txt --run-dir data/run --steps 200000
```

`caffeinate` keeps the Mac awake. Stop everything with Ctrl-C and start it again with the same command. `--site` is `cheap`, `middle` or `costly`: $40, $100 or $250 lost per MWh not used. Follow along with `tail -f data/agent/events.jsonl`.

## Use it with your own job

The job has to do two things:

- On `SIGTERM`, save and exit with code 75. Any other code except 0 counts as not saved.
- Continue from its last save when the same command runs again.

Start the job itself rather than through a wrapper that hides its exit code.

## The event log

| Event | Fields |
|---|---|
| `call_received` | `number`, `day`, `opens` and `closes`, null when the site keeps running |
| `calls_refused` | `reason`, once per new reason |
| `started`, `pause_requested`, `shutdown_requested`, `finished` | |
| `stopped` | `saved`, `killed`, `seconds_to_stop` |
| `crashed` | `code`, `signal`, `in_a_row`. It gives up after 5 in a row |
| `power` | `state`, `seconds`, `system_watts`, `gpu_watts`, at least every 5 minutes |

## The price rule

[`price.rs`](src/price.rs) decides when power costs more than a site earns from it. It switches off once running has lost as much as a stop and restart would, and on again as soon as the price is low, or when no price has arrived for 15 minutes. The owner says what a stop costs, and sets the longest pause and the most pauses in 24 hours. **The agent doesn't use it yet.** For now it only runs on past prices:

```sh
(cd forecast && uv run peakcall prices)   # ERCOT's settled prices since 2020, about 2 minutes
cd agent && cargo run --release --bin peakpause-replay -- ../data/quarter_hours.csv > ../reports/prices.jsonl
```

Each line of [`prices.jsonl`](../reports/prices.jsonl) is one zone, site, cost of a stop and calendar year, with the dollars saved for each MW: by the price rule, by the evening call, and by being off when either says so. It is a backtest. It decides on the settled price of the quarter hour before, and sets no owner limits. The savings swing a lot from year to year, so quote the weakest year along with any other.

The rules this code follows are in [STANDARDS.md](STANDARDS.md).
