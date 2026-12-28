# Standards for the agent and its job

The agent runs unattended on someone's machine and stops their work, so it has to be small, predictable and easy to check. A rule here is either enforced by a check or listed under [What a person checks](#what-a-person-checks). If a change can't meet a rule, change the rule in its own pull request and say why.

`bash agent/check.sh` and `bash train/check.sh` run everything, on macOS and Linux for the agent and on macOS for the job.

## Promises

| Promise | Check |
|---|---|
| The job is gone when the window opens. It is asked to save early, and killed at the opening if it is still there | `supervisor.rs` simulates 400 window positions against jobs that save at once, slowly, at the last second, never, or crash. `pausing.rs` does it with real processes |
| Nothing starts until the calls have been looked up once | `supervisor.rs` |
| A changed, shortened or rewritten call log is refused, and the last good one stays in force | `ledger.rs` changes every byte and cuts at every length |
| No call means keep running. The agent never guesses | `pausing.rs` |
| Tomorrow's call doesn't end today's pause | `pausing.rs` |
| The price rule never says off without a price from the last 15 minutes, for longer than the owner's longest pause, before running has lost what a stop costs, or more often than the owner allows in any 24 hours | `price.rs` |
| A high price only gives advice until the owner allows pauses. Then it pauses the job, and the log says that the price did it | `prices.rs`, with real processes |
| A pause for the price never keeps the job alive into the window of a call, and a low price never ends that window early | `supervisor.rs` |
| Restarting the agent continues the same pause and gives no new allowance of pauses | `price.rs`, and `prices.rs` with real processes |
| A price page that changed shape, or whose time could mean two different hours, is refused | `ercot.rs`, on a saved page |
| The price rule works on real prices: on December 22, 2026 it switches off once in the South zone, for 35 minutes | `price.rs` |
| A replayed decision never sees the price it is about to pay | `replay.rs` |
| On the CPU, a paused job ends with the same weights and losses as one that never stopped. On a Mac's GPU even two runs that never stop differ slightly | `test_resume.py`, on the CPU |
| An agent that is started again after it was killed stops the job it left behind before it starts a new one, and before the window opens. Until it is started again, nobody pauses that job | `supervisor.rs`, and `pausing.rs` with real processes |
| Damaged saved calls are fetched again. Until then nothing starts | `pausing.rs` |
| On a clock that is wrong by more than 5 seconds, the pause is still at the right moment, once the calls were fetched over HTTPS | `clock.rs`, `feed.rs` and [the failure test](../drill/README.md) |
| If the agent dies, the job saves and leaves, because nobody would pause it any more | `test_cli.py` |

## Budgets

A budget goes up only with a reason in the pull request.

| Budget | Limit | Measured | Check |
|---|---|---|---|
| Memory allocations to check the call log, decide on a call, read and decide on a price, and write an event | 0 | 0 | `budgets.rs` |
| Wake-ups while waiting | 1 in 5 seconds | 1 in 30 seconds | `budgets.rs`, on Linux |
| Peak memory | 8 MB | 3.2 MB | `budgets.rs`, on Linux |
| Call log | 16 MB, 64 KB a line | 5.8 MB for ten years, checked in 11 ms | `ledger.rs` |
| Price page | 64 KB, fetched once a minute | 8 KB | A person |
| Function length, parameters | 40 lines, 4 | | clippy |
| Replay of seven years of prices for 60 sites | none set | 0.35 s | |
| Extra memory to save or load a 131 MB checkpoint | none set | 1 MB to save, 0 to load | |

Measured on a 4-core Linux cloud machine, release build, December 2026. Fetching the log starts curl, which does allocate, once every 15 minutes, and once a minute for the price page.

## Rules

| Rule | Where it comes from | Check |
|---|---|---|
| Everything has a limit: file sizes, waiting times, restarts, window length | [TigerStyle](https://github.com/tigerbeetle/tigerbeetle/blob/main/docs/TIGER_STYLE.md) | A person |
| Get memory at the start and reuse it | TigerStyle, [NASA's Power of Ten](https://en.wikipedia.org/wiki/The_Power_of_10:_Rules_for_Developing_Safety-Critical_Code), [The Rust Performance Book](https://nnethercote.github.io/perf-book/heap-allocations.html) | `budgets.rs` |
| Sleep until a signal or a deadline. Never look again and again | [Apple's energy guide](https://developer.apple.com/library/mac/documentation/Performance/Conceptual/power_efficiency_guidelines_osx/Timers.html) | `budgets.rs`, clippy bans `sleep` |
| Look at the clock every 30 seconds anyway, because timers stand still while a laptop sleeps | [Rust issue 100141](https://github.com/rust-lang/rust/issues/100141) | A person |
| Fetch the whole log on a fixed schedule, changed or not | [Constant work, AWS](https://aws.amazon.com/builders-library/reliability-and-constant-work) | A person |
| No `unsafe`, panics, unchecked arithmetic, indexing or silent number conversions | [ANSSI's Rust guide](https://anssi-fr.github.io/rust-guide/checklist.html), [Microsoft's Rust guidelines](https://microsoft.github.io/rust-guidelines) | rustc, clippy |
| Overflow checks stay on in the release build | ANSSI | `Cargo.toml` |
| Decisions are separate from actions, so every case can be tested without a clock or a process | TigerStyle | `supervisor.rs` and `price.rs` have no I/O |
| Written to disk before acting on it, past the drive's own cache on a Mac | [SQLite on fsync](https://sqlite.org/forum/info/b94afa45dda82aae8cbf49f9d511a00b332870fc926cba18954acd889bbfb7cd) | A person |
| Few dependencies, known licences, no known vulnerabilities, none unused. No TLS stack or async runtime | ANSSI | cargo-deny, cargo-machete |
| The job reads its loss every 10 steps, so the processor doesn't wait for the GPU at each one | [PyTorch tuning guide](https://docs.pytorch.org/tutorials/recipes/recipes/tuning_guide.html) | A person |

Two common tips we left out. A faster allocator does nothing for a program that doesn't allocate. Aborting on a panic saves a little space, but we'd rather keep the normal exit.

## What a person checks

- A new limit is a named constant, and running into it is handled and logged.
- A new dependency says why the standard library or the system isn't enough.
- A comment gives a reason the code can't show.
- Speed claims come with a measurement and the machine it was taken on.
