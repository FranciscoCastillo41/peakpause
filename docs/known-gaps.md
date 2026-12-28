# Known gaps

Things we know are missing and intend to fix. Every row ends one of two ways: it gets fixed, or we decide it doesn't matter. Either way the row is deleted in that pull request. Limits we can't fix are in the [README](../README.md#how-it-does-on-past-data).

| Gap | Why it matters | Done when |
|---|---|---|
| The evening job's new home on GitHub is unproven, and its free hosting on Azure ends in January 2027 | GitHub's timer is often hours late, and a missed evening can't be filled in later | GitHub has published on real evenings with Azure only standing by, and Azure is switched off |
| The Azure job's GitHub token expires in March 2027 | It costs an evening of the record if Azure is still in use by then | Azure is switched off and the token is deleted |
| Once Azure is off, the job and its watcher both depend on GitHub's timer | If the timer stops, nobody is told that a call is missing | Something outside GitHub notices a missing call |
| The page says how each live call and month went, but not how the opponent did. `peakcall score` does it by hand | The live record is the only fair test, and visitors can't see whether we beat the simple rule | The page shows each finished live month next to the opponent's |
| A logged call doesn't say which version of the code made it, and some of its downloads are overwritten the next evening | A past call can't be recomputed exactly, and a change of method doesn't show in the record | Each entry names its code version, and its inputs are kept |
| The page's checks only run in Chromium. Safari on an iPhone, Firefox and a screen reader haven't been gone through | Every iPhone visitor uses Safari's engine | The list in the [page standards](../site/STANDARDS.md#what-a-person-checks) has been done on a real iPhone, and the browser tests also run in WebKit and Firefox |
| The value of a peak is typed into the code. A test compares it with Oncor's own sheet of October 2026, but nothing notices a newer sheet | A new rate, up to twice a year, would make the dollar figures wrong without any check failing | A check asks for the new sheet after a set date |
| Your bill only knows Oncor's rate for sites on lines of 60 kV or more | Sites of other utilities, or on smaller lines, see a bill that isn't theirs | Current rate sheets of the other large Texas utilities are read and checked by hand |
| The size, share and cost that a site type starts with are our guesses | A visitor who doesn't change them sees a bill for a site that may not exist | Someone who runs such a site has confirmed or corrected each one |
| The bill under twelve peaks is a range from two assumptions | The real rate can land outside it | The utility's request, due by June 1, 2027, replaces the range |
| Live calls use estimates for the evening's last hours and preliminary demand. The backtest uses final numbers | Live results could be worse than the backtest for this reason alone | The effect has been measured on live months |
| The agent hasn't paused a job for a live call yet, only in tests | The whole chain, from the evening's call to a stopped job, is unproven | An event log shows one live pause, start to finish |
| Nothing starts the agent again after it was killed, unless the owner sets that up | Until it is back, nobody pauses the job it left behind | The repository has a service file for systemd and one for launchd, each tried with a killed agent |
| The agent hasn't paused a job for a real price jump yet, only in tests and with a made-up limit on a calm day | Nobody has seen the rule work through a real jump on a running job | Two weeks on a simulated site, with every pause explained by the event log and none on an old price |
| Nobody has seen how ERCOT's page writes a price of $1,000 or more. The agent takes one with or without a comma, the Cloudflare reader refuses a comma | The Now screen could miss the highest prices | The reader takes both too, or a saved page shows which one ERCOT uses |
| The rate reader's checks for customers, divisions and percentages work on the mistakes they were made for. The third sealed set had no wide table and its customer groups are in headings, so it barely tested them | The perfect score on that set says little about scanned tables | It passes on new sealed questions about a scanned document with wide tables |
| The reader can't read dates with a four-digit year in numbers, such as 03/01/2024 | It gives no answer when a document only writes its date that way | A test covers such a date |
| The live price reader and the agent drop the repeated hour when Texas sets its clocks back, because ERCOT's page doesn't say which of the two hours it shows | One hour a year has no live prices | A test covers both hours of that night |
| The Now screen doesn't read ERCOT's hourly list of full power lines live | It can say a line is the likely cause of a jump, but not which one | A live jump names its line once ERCOT has listed it |
