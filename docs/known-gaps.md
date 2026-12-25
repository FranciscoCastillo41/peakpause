# Known gaps

Things we know are missing and intend to fix. Every row ends one of two ways: it gets fixed, or we decide it doesn't matter. Either way the row is deleted in that pull request. Limits we can't fix are in the [README](../README.md#how-it-does-on-past-data).

| Gap | Why it matters | Done when |
|---|---|---|
| The evening job's new home on GitHub is unproven, and its free hosting on Azure ends in January 2027 | GitHub's timer is often hours late, and a missed evening can't be filled in later | GitHub has published on real evenings with Azure only standing by, and Azure is switched off |
| The Azure job's GitHub token expires in March 2027 | It costs an evening of the record if Azure is still in use by then | Azure is switched off and the token is deleted |
| Once Azure is off, the job and its watcher both depend on GitHub's timer | If the timer stops, nobody is told that a call is missing | Something outside GitHub notices a missing call |
| The page says how each live call and month went, but not how the opponent did. `peakcall score` does it by hand | The live record is the only fair test, and visitors can't see whether we beat the simple rule | The page shows each finished live month next to the opponent's |
| A logged call doesn't say which version of the code made it, and some of its downloads are overwritten the next evening | A past call can't be recomputed exactly, and a change of method doesn't show in the record | Each entry names its code version, and its inputs are kept |
| The page is only tested in Chromium. Safari, Firefox and a screen reader haven't been gone through | Every iPhone visitor uses Safari's engine | The list in the [page standards](../site/STANDARDS.md#what-a-person-checks) has been done on a real iPhone, and the browser tests also run in WebKit and Firefox |
| The value of a peak is typed into the code from one utility's rate, found on a third-party site | A new rate would make the dollar figures wrong without any check failing | The rate comes from the utility's own tariff, with a date after which a check asks for a new one |
| Live calls use estimates for the evening's last hours and preliminary demand. The backtest uses final numbers | Live results could be worse than the backtest for this reason alone | The effect has been measured on live months |
| The agent hasn't paused a job for a live call yet, only in tests | The whole chain, from the evening's call to a stopped job, is unproven | An event log shows one live pause, start to finish |
| The rate reader sometimes gives one charge for another, because its checks compare the date, unit and customers but not the name of the charge | It was wrong this way once in each question set, and a wrong rate is worse than none | An answer whose section names another charge is thrown away, shown on new sealed questions |
| In some tables the reader loses the customer group above a column, so it can't tell that the column is for other customers | It gave a Secondary rate for a Primary question on the sealed set | Every column in the test documents has its group, shown on new sealed questions |
