# The failure test

Starts 900 copies of [the pause agent](../agent/README.md) on one machine, breaks 800 of them on purpose, and scores what survives. The rules were [written down](RULES.md) before the first run.

## The scores

Sites that passed, out of 100 for each row. Both runs were on GitHub on December 27, 2026, with seed 20261227, so the same sites broke at the same moments: [the agent as it was](https://github.com/FranciscoCastillo41/peakpause/actions/runs/52187792985) and [with its fixes](https://github.com/FranciscoCastillo41/peakpause/actions/runs/52188099868).

| | What we broke | a0d09f0 | 43e1b1a |
|---|---|---|---|
| 0 | Nothing | 100 of 100 | 100 of 100 |
| 1 | Connection lost after the call | 100 of 100 | 100 of 100 |
| 2 | Connection lost before the call | 100 of 100 | 100 of 100 |
| 3 | Connection back 5 minutes into the pause | 100 of 100 | 100 of 100 |
| 4 | Same call twice, then a second one | 100 of 100 | 100 of 100 |
| 5 | List old, out of order or cut off | 100 of 100 | 100 of 100 |
| 6 | Agent killed | 66 of 100: 34 on during the pause, 34 two jobs at once, 34 log wrong | 100 of 100 |
| 7 | Power lost, saved list damaged | 0 of 100: 100 not back in time | 100 of 100 |
| 8 | Clock 5 minutes slow | 0 of 100: 100 on during the pause, 100 not back in time | 100 of 100 |

- **Agent killed.** The 34 failures are the sites where the job was running at that moment. The old job ran through the whole pause beside its replacement, while the log said "stopped". The 66 where the job was saving or already off were fine.
- **Power lost.** The agent refused to start with a damaged list, so the job never came back.
- **Clock slow.** The job stopped about 3 minutes into the pause. It wasn't back when the test stopped watching, 3 minutes after the end.
- **Connection lost before the call** passes because the agent keeps running and says why, which is the rule. All 100 sites still missed the pause.

The trials for the plan had already shown the first two faults, and the code the third, so the fixes were written before the first score was in. 100 out of 100 still allows a real failure rate of up to 3%. The result of every site is in [`reports/failure-test/`](../reports/failure-test/), and the table comes from `cargo run --release -- table`.

## Run it

```sh
bash drill/run.sh COMMIT SEED score.jsonl      # about 90 minutes, on Linux
cargo run --release -- table score.jsonl       # in this folder, adds up a score
```

`COMMIT` is the version of the agent to test. The same `SEED` breaks the same sites at the same moments. It needs Rust, curl, openssl, faketime and about 2 GB of memory. GitHub runs it too, from the [drill workflow](../.github/workflows/drill.yml).

## How it works

- **The agents are the real program.** Each has its own folder and reads its calls from its own address, with the system's curl and a real certificate check.
- **The list of calls** is made up, with one pause of an hour, 20 to 25 minutes after the site starts. An openssl server shows it.
- **A line runs between each agent and that server.** The test can cut it, or change what the list shows.
- **The job is a stand-in.** It does no work, says four times a second that it is alive, and takes 5 to 20 seconds to save.
- **The referee** writes down each sign of life when it arrives. The agent's own log is checked against it.

## What it can't show

- All sites share one machine and one disk, and no real work is stopped.
- The sites never talk to each other. This tests a fleet that fails safely, not a cluster that has to agree.
- It doesn't test someone who can write to the public list. The list shows that an old call was changed, not who added a new one.
- It leaves out the agent's [price rule](../agent/README.md#the-price-rule), which reads another page.
- All jobs come back in the same minute. For large sites that would be a jump in demand of its own.
