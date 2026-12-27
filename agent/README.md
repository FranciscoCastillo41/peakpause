# The agent

A small Rust program that runs a job on your machine and stops it for the hours of the evening call. It follows fixed rules. There is no AI in it.

1. Every 15 minutes it fetches the public [call log](../forecast/src/peakcall/ledger.py) and checks its hash chain.
2. Two minutes before a pause it asks the job to stop. The job saves its place and leaves. If it is still there when the window opens, it is killed.
3. When the window closes it starts the same command again, and the job continues.
4. If you allow it, it also stops the job while power costs more than you earn from it. See [the price rule](#the-price-rule).
5. Every start, stop and crash goes into `events.jsonl`, with the average power on an Apple silicon Mac.

If the agent is killed, start it again with the same command: it stops the job it left behind, and then starts a new one. Let a service manager such as systemd or launchd do that, because nobody pauses the job while the agent is gone. If this machine's clock is wrong, the agent notices when it fetches the log and moves the pause to the right moment.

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

Leave the job's standard input alone: it holds the lock that lets the next agent find it. Start the job itself rather than through a wrapper that hides its exit code.

## The event log

| Event | Fields |
|---|---|
| `call_received` | `number`, `day`, `opens` and `closes`, null when the site keeps running |
| `calls_refused` | `reason`, once per new reason |
| `clock_wrong` | `seconds_behind`, when that changed. Zero once the clock is right again. Other times in the log are this machine's |
| `price_refused` | `reason`, once per new reason |
| `price_advice` | `off`, true when the price rule wants the job off. `price` in dollars per MWh and `priced_at`, both null when there is no fresh price. Only when the advice changes |
| `pause_requested` | `because`, `call`, `price` or `leftover`, a job from an agent that was killed |
| `started`, `shutdown_requested`, `finished` | |
| `stopped` | `saved`, null for a leftover job, `killed`, `seconds_to_stop` |
| `crashed` | `code`, `signal`, `in_a_row`. It gives up after 5 in a row |
| `power` | `state`, `seconds`, `system_watts`, `gpu_watts`, at least every 5 minutes |

## The price rule

[`price.rs`](src/price.rs) decides when power costs more than a site earns from it. It switches off once running has lost as much as a stop and restart would, and on again as soon as the price is low, or when no price has arrived for 15 minutes. The owner says what a stop costs, and sets the longest pause and the most pauses in 24 hours.

It is off unless you name your zone and all four limits:

```sh
agent/target/release/peakpause-agent --site middle --state-dir data/agent \
  --zone west --earns 100 --restart-cost 25 --longest-pause 240 --pauses-a-day 4 -- YOUR JOB
```

| Option | What it is |
|---|---|
| `--zone` | `west`, `north`, `south` or `houston` |
| `--earns` | Dollars the site earns from each MWh. Above this price, running loses money |
| `--restart-cost` | Dollars one stop and restart loses, for each MW |
| `--longest-pause` | Minutes, at most a day |
| `--pauses-a-day` | Counted over any 24 hours, also across restarts of the agent |
| `--pause-on-price` | Lets the rule stop the job. **Without it you only get `price_advice` in the log** |

Try it as advice first, and add `--pause-on-price` once you agree with what it says. The evening call works the same either way, and the job is off when either of the two says so.

Once a minute the agent reads the zone's price from [ERCOT's public page](https://www.ercot.com/content/cdr/html/hb_lz.html), which has a new one every five minutes. It takes no commands from anyone. A page it can't read, or a price older than 15 minutes, is logged and never guessed at, and the job runs. The page may refuse visitors from outside the United States. A site that pays a fixed price for power gains nothing from this.

The same rule runs on past prices:

```sh
(cd forecast && uv run peakcall prices)   # ERCOT's settled prices since 2020, about 2 minutes
cd agent && cargo run --release --bin peakpause-replay -- ../data/quarter_hours.csv > ../reports/prices.jsonl
```

Each line of [`prices.jsonl`](../reports/prices.jsonl) is one zone, site, cost of a stop and calendar year, with the dollars saved for each MW: by the price rule, by the evening call, and by being off when either says so. It is a backtest. It decides on the settled price of the quarter hour before, and sets no owner limits. The savings swing a lot from year to year, so quote the weakest year along with any other.

The rules this code follows are in [STANDARDS.md](STANDARDS.md).
