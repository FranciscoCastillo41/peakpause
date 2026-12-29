# Main decisions

What we chose and why. A decision that changes is edited here in the same pull request.

## The call

- **Compare a chance with a cost, instead of chasing a sharper demand forecast.** ERCOT's own forecast of tomorrow's peak is still the better one. What a site needs is whether a pause is worth its cost, and that is where the backtest gains ([results](../README.md#how-it-does-on-past-data)).
- **Simulate the rest of the month.** Tomorrow only matters if no other day ends up higher, so a forecast for tomorrow alone can't answer the question. The simulation replays whole past forecast runs, because the errors in one run tend to share a sign ([`peak_day.py`](../forecast/src/peakcall/peak_day.py)).
- **Lower the chances with one correction.** Uncorrected, they added up to more peaks than happened. In the backtest each month is corrected using only the months before it ([`correction.py`](../forecast/src/peakcall/correction.py)).
- **Wait until 6 PM Central.** The backtest treats the day before as fully known, so a live call waits until most of that day has been measured ([`live.py`](../forecast/src/peakcall/live.py)).
- **Read the 14:30 ERCOT forecast and one named weather model, even when something newer exists.** The backtest only has those, and live calls must see the same inputs ([`fetch.py`](../forecast/src/peakcall/fetch.py)).
- **Give the opponent every advantage.** The rule we compare with uses ERCOT's free forecast and settings picked with hindsight. Beating a weak rule would prove nothing.

## The record

- **Keep the log as a public file in Git, not in a database.** Anyone can check it, and the time of each push shows that the call came first. Every entry carries the hash of the one before it, and the checks compare the log with its earlier version, because a hash chain can't show that the end was cut off. GitHub refuses force pushes to `main` ([`ledger.py`](../forecast/src/peakcall/ledger.py)).
- **A missing call is better than a guessed one.** If a source is missing or changes shape, the job fails and the evening stays empty.
- **Only live calls count as a fair test.** The method was chosen while looking at the backtest months, so the two are always labelled and never added together.

## Running it

- **Train again every evening.** It takes under a minute, and there is no saved model to go stale ([`infra/`](../infra/README.md)).
- **Move the evening job from Azure to GitHub.** Azure's free period ends in January 2027. GitHub stays free for public repositories, and it hands each run a token that never has to be renewed. Until the new job has published calls on real evenings, both run and the first to finish publishes ([`evening.yml`](../.github/workflows/evening.yml)).
- **Start the job every hour, not once in the evening.** GitHub's timer has been hours late for most daily jobs since the autumn of 2026 ([measurements](https://dev.to/nsakenov/how-late-do-github-actions-cron-jobs-run-320c)), and our own watcher once started seven hours late. In its first 36 hours our own hourly job started five times, up to seven hours apart. So a run that starts after 2 PM Central waits for the evening, any run up to midnight can make the call, and every other run ends at once. A later gap was over ten hours, so each published call also books the next evening's run ([`next-evening.yml`](../.github/workflows/next-evening.yml)).
- **Two runs can't publish the same evening.** GitHub refuses a write if the log changed since it was read, and the log refuses a second call for a day ([`evening.py`](../forecast/src/peakcall/evening.py)).
- **Build the page as plain files that load nothing from others.** An outage at a data source can't break it, and visitors aren't tracked ([page standards](../site/STANDARDS.md#decisions)).

## The bill

- **Show the new rules as a range, not one number.** Utilities have until June 2027 to ask for the new rates. The low end keeps today's rate. The high end spreads the same yearly cost over twelve peaks, which are lower on average than summer's four. Neither is a limit ([`bill.ts`](../site/src/bill/bill.ts)).
- **Decide each pause with the rules of its own bill.** One summer peak is worth three times as much today, so a site pauses on more summer days than it will under twelve peaks, and never in winter.
- **One site for every screen.** Entering it again on each screen would let two screens disagree about the same site.
- **The AI rate reader's scores sit behind the bill, not beside it.** A site cares about its bill first. How the rate was read is the proof ([`Proof.tsx`](../site/src/bill/Proof.tsx)).

## The agent

- **Fixed rules, no AI.** It stops someone's work without asking, so it has to be predictable ([agent](../agent/README.md)).
- **No call means keep running, and a job that won't stop is killed when the window opens.** The first avoids stopping work on a guess. The second is there because one job still running in the window can lose the month's saving ([agent standards](../agent/STANDARDS.md#promises)).
- **The job holds a lock, so a restarted agent can find it.** A saved process number alone could belong to another program by now. The lock is on the job's empty input, so it disappears exactly when the job does and no job has to know about it ([`job.rs`](../agent/src/job.rs)).
- **Stop a job left behind instead of taking it over.** Only a parent sees how a process ends, and the job continues from its save anyway ([`supervisor.rs`](../agent/src/supervisor.rs)).
- **Take the time from the server that has the calls.** Whoever publishes the calls already decides when a job is off, so this trusts nobody new and needs no time service ([`clock.rs`](../agent/src/clock.rs)).
- **Off when either the call or the price says so, not one formula for both.** A formula that added the two did slightly worse on past prices, and two plain rules can each be explained and scored alone ([`replay.rs`](../agent/src/replay.rs)).
- **React to the last price, don't forecast the next one.** ERCOT publishes a price seconds after each five-minute run, and its own look-ahead did worse than the last price beyond half an hour. Waiting one quarter hour already keeps most of what perfect timing would save ([`prices.jsonl`](../reports/prices.jsonl)).
- **Stop once running has lost what a stop costs.** Stopping at every high price ate most of the saving for a site that is slow to restart. This is the usual answer to renting or buying when nobody knows for how long, and it has no setting to tune ([`price.rs`](../agent/src/price.rs)).
- **Now follows live prices, and replays recorded days when there are none.** Our own reader on Cloudflare is the one address besides the page's own that it loads from, and only this screen does. If it fails, the evening call and everything else still work ([`useLivePrices.ts`](../site/src/now/useLivePrices.ts)).
- **No advice on a price older than 15 minutes.** The price rule has the same limit, because acting on an old price is worse than running as usual ([`data.ts`](../site/src/now/data.ts)).
- **Read live prices with a timer on Cloudflare's free plan.** GitHub's timer is often hours late, Azure's free period ends in January 2027, and a browser can't read ERCOT's page from another site. The free plan stops answering at its limit instead of charging ([`prices/`](../prices/README.md)).
- **Take a price run only if it is newer than the last.** ERCOT's page sometimes shows an older copy of itself a few seconds after a newer one ([`days.ts`](../prices/src/days.ts)).
- **Show how long past jumps lasted, not a price forecast.** It is a count anyone can check. A forecast line would promise what ERCOT's own look-ahead couldn't keep ([`endings.ts`](../site/src/now/endings.ts)).
- **The price rule reads no clock, file or network.** The replay and the agent can then run the same code, so what was tested is what will switch ([`price.rs`](../agent/src/price.rs)).
- **The agent reads ERCOT's page itself, not our copy on Cloudflare.** Our cloud can then be down or broken into, and no site is switched because of it ([`ercot.rs`](../agent/src/ercot.rs)).
- **The price rule only gives advice until the owner allows pauses, and has no default limits.** Only the owner knows what a stop costs, and a program that stops work shouldn't start doing it after an update ([agent](../agent/README.md#the-price-rule)).
- **The event log is the agent's memory of price pauses.** A second file could disagree with the record that people read ([`events.rs`](../agent/src/events.rs)).

- **Break the real program on a real clock, not a model of it.** A run takes 90 minutes because the shortest pause is an hour. A simulated clock would be faster, but it would leave out curl, signals, files and process ids, which is where a killed agent goes wrong ([the failure test](../drill/README.md)).
- **The failure test keeps its own time.** An agent that has lost track of its job writes a log that looks fine ([`referee.rs`](../drill/src/referee.rs)).

## The rate reader

- **The model points at lines, and code copies them.** Asked to repeat a line, a small model changed some of its words. A line number can't be misquoted ([`reader.py`](../reader/src/ratereader/reader.py)).
- **Code works out which column a number is in.** Asked to count columns, the model picked the right row and the wrong rate. Positions on the page settle it ([`tables.py`](../reader/src/ratereader/tables.py)).
- **Code checks what a number is for, not only that it is there.** Every wrong answer on the first two sealed sets was a real number from the document, for other customers, another charge or another unit ([`customers.py`](../reader/src/ratereader/customers.py), [`charges.py`](../reader/src/ratereader/charges.py)).
- **Word search instead of a second model.** Rate documents use the same few terms throughout, so matching words finds the passages, and there is nothing more to install ([`search.py`](../reader/src/ratereader/search.py)).
- **An open model on your own machine.** A contract is private, so the reader has to work without sending it anywhere.
- **The questions came before the reader, and 20 stay sealed until the end.** Otherwise the score would only show how well it was tuned ([reader standards](../reader/STANDARDS.md#the-exam)).
