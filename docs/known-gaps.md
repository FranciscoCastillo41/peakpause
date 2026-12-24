# Known gaps

Things we know are missing and intend to fix. Every row ends one of two ways: it gets fixed, or we decide it doesn't matter. Either way the row is deleted in that pull request. Limits we can't fix are in the [README](../README.md#how-it-does-on-past-data).

| Gap | Why it matters | Done when |
|---|---|---|
| The free hosting for the evening job ends in January 2027 | The calls would stop, and a missed evening can't be filled in later | The job runs somewhere that stays free |
| The job's GitHub token expires, and the only reminder is the email after a missed call | It costs at least one evening of the record | Something warns us before it expires |
| A finished live month isn't scored on the page. `peakcall score` does it by hand | The live record is the only fair test, and visitors can't see how it went | The page shows each finished live month next to the opponent's |
| A logged call doesn't say which version of the code made it, and some of its downloads are overwritten the next evening | A past call can't be recomputed exactly, and a change of method doesn't show in the record | Each entry names its code version, and its inputs are kept |
| The page is only tested in Chromium. Safari, Firefox and a screen reader haven't been gone through | Every iPhone visitor uses Safari's engine | The list in the [page standards](../site/STANDARDS.md#what-a-person-checks) has been done on a real iPhone, and the browser tests also run in WebKit and Firefox |
| The page and README price all 12 months, and don't say that today's bills count only June to September | Texas [adopted the 12-month rule](https://interchange.puc.texas.gov/Documents/58000_89_1711276.PDF) in December 2026, but utilities have until June 2027 to apply for rates that use it. Under [Oncor's rate rules from 2023](https://interchange.puc.texas.gov/Documents/54817_28_1322201.PDF), a pause in December saves nothing | Both say which months count today, and what a pause is worth under each rule |
| The value of a peak is typed into the code from one utility's rate, found on a third-party site | A new rate would make the dollar figures wrong without any check failing | The rate comes from the utility's own tariff, with a date after which a check asks for a new one |
| Live calls use estimates for the evening's last hours and preliminary demand. The backtest uses final numbers | Live results could be worse than the backtest for this reason alone | The effect has been measured on live months |
| The agent hasn't paused a job for a live call yet, only in tests | The whole chain, from the evening's call to a stopped job, is unproven | An event log shows one live pause, start to finish |
