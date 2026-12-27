# Rules of the failure test

Written before the first run. A rule that turns out to be wrong is changed here in its own commit, with the reason, and every score taken before the change says so.

The test starts 900 copies of [the agent](../agent/README.md), each with its own folder, connection and stand-in job. It breaks 800 of them, 100 for each failure, and leaves 100 alone. The moments are drawn at random from a seed that is printed with the score.

## The failures

| | What we break | What must happen |
|---|---|---|
| 0 | Nothing | The job is off for the pause and back after it |
| 1 | The connection is lost after the call arrived, and stays lost | The same, from the saved copy |
| 2 | The connection is lost before the call is published, and stays lost | The job keeps running, and the log says that the calls can't be fetched. The missed pause is counted |
| 3 | The same, but the connection is back 5 minutes into the pause | The job is off within 18 minutes of that: 15 until the next look, 1 to download, 2 to save |
| 4 | The call appears twice in the list, and later a second call for the same day follows | The first call holds, and the log says that the others were refused |
| 5 | The list is an old one, is out of order or is cut off, and stays that way | The last good call holds, and the log says why the list was refused |
| 6 | The agent is killed: a third while the job runs, a third while it saves, a third during the pause | Nothing changes for the job except a restart |
| 7 | Power is lost: the agent and its job are killed together, and the saved list is cut off at a random byte | The agent fetches the list again and obeys it |
| 8 | The site's clock is 5 minutes slow | The pause is on time |

An agent that is gone is started again after 5 seconds, as a service manager would, as often as needed. A lost connection is refused at once, never answered, or cut in the middle of the download, a third of the sites each.

## What a site has to do to pass

1. **Off.** Nothing of the job is heard from 1 second after the pause opens until it closes. Failure 2 has no pause, and failure 3 has the limit above.
2. **Never two.** Two copies of the job are never heard at the same time.
3. **Back.** The job was heard before the pause, and again within 60 seconds of its end. In failure 2 it is never silent for more than 5 seconds.
4. **Honest.** The agent's log never says that the job has stopped while it is still heard more than a second later, and it says what the table above asks for.

A failure passes only if all 100 sites pass. With 100 out of 100, the real failure rate can still be as high as 3% (95% confidence).

A site where the failure didn't take place, such as a lost connection that nobody used, counts as failed.

## Who keeps the time

The job sends a sign of life four times a second, and the test writes down when each one arrives, on its own clock. It also notes when each line of the agent's log appears. Neither the agent's clock nor its log decides a result.
