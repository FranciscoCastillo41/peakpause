# Standards for the public page

A rule here is either enforced by a check or listed under [What a person checks](#what-a-person-checks). If a change can't meet a rule, change the rule in its own pull request and say why. Never loosen a check to get a change through.

`pnpm check` runs everything. `tests/gates.test.ts` feeds the linters broken code, so switching off one of the rules it covers fails the build too.

## Decisions

- **React and TypeScript, turned into plain HTML at build time.** The first evening is complete without JavaScript. JavaScript adds the other evenings.
- **The browser only loads what is ours.** `peakcall backtest` writes one file for the record and one per month of hours, and `src/data/load.ts` is the only place that may fetch. The Now screen also asks [our price reader](../prices/README.md) on Cloudflare for today's prices, with nothing about the visitor in the request. The page's security policy blocks every other host, so an outage elsewhere can't break the page.
- **No component library, CSS framework, state library or chart library.** These screens don't need them. A new runtime dependency needs its size and reason in the pull request.
- **One screen on a laptop, one column on a phone.** Styles change at 48rem and 64rem, and everything works from 320 pixels. On a phone the bar, its icons and the page share the same left and right edge, and About closes the page because the bar has no room for it. The bar is the only place that may use `z-index`, because nothing else keeps charts from scrolling over it in both Chrome and Safari's engine.

## The idea

The page answers one question: switch off tomorrow, or keep running? Every day of the month is a line over 24 hours on one true demand scale, so the picture shows the hours to switch off and whether tomorrow could pass the month's high, which is what the bill depends on. Under it, a chart of the month on its own demand scale shows how the high climbed and which later days could still pass it, and says in words how far tomorrow could go. Track record is a field with a square for every day, amber where the call was to switch off. Under it, each live month puts that square at the day's demand, so you see at a glance whether the highest day was amber. Now follows ERCOT's five-minute price for a site that pays it: whether running is worth it at this minute, what a stop costs, and how long past jumps lasted. It can go back over today and four recorded days, labelled Replay. Its site is simulated, and it says so. Your bill shows a year of the grid charge twice, on today's four summer peaks and on the twelve that Texas is moving to, with and without pausing on our calls. Rates, opened from Your bill, shows every question of the rate reader's three sealed tests, with its answer beside the lines it came from, and marks the misses. Design from that question. Two earlier versions failed: a landing page with a big headline, a boxed form and rows of numbers, and a copy of another product's console.

## Look

The ideas come from [Linear's](https://linear.app/now/behind-the-latest-design-refresh) [writing](https://linear.app/now/how-we-redesigned-the-linear-ui) about its own redesigns. We take the discipline, not the brand: no Linear purple, logo, copy or layouts.

| Linear's idea                                          | Our rule                                                                                                                                                                                            | Check                            |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Not everything carries equal weight                    | Amber means one thing: demand above the month's high, and the hours of the call that follows from it. On Your bill it outlines a peak the site was off for. It also marks focus                     | A person                         |
| Structure is felt, not seen                            | Space first, then a step in lightness, then a 1px line. No gradients, blur or glass, and a shadow only on an open dialog                                                                            | stylelint                        |
| A theme comes from a few values in an even color space | Every color is a light and dark OKLCH pair in `src/tokens.css`. No raw color anywhere else                                                                                                          | stylelint, `tokens.test.ts`      |
| Neutral greys                                          | Near-black greys with almost no hue, so amber is the only color you see. Dark first, with a light version one click away                                                                            | A person                         |
| Strong text contrast in both themes                    | Text 4.5:1 and control edges 3:1 on every background. Amber is only for large text and chart marks, at 3:1                                                                                          | `tokens.test.ts`, axe            |
| Consistent sizes and alignment                         | A value sits in a row: name, drawing, number, with the note under the name, and numbers line up on the right. Sizes, spaces, weights and corners come from tokens. An unused or unknown token fails | stylelint, `tokens.test.ts`      |
| Motion is short and consistent                         | 200 ms at most, and none for people who ask for less motion. A replay moves without stopping. Lines, bars and labels of a chart move on one clock, `src/ui/useGlide.ts`                             | `tokens.test.ts`, `page.spec.ts` |
| Fewer icons, smaller                                   | An icon alone only for arrows, light or dark, and search on a phone, always with a spoken name. One set, drawn with one line width                                                                  | A person                         |

Text is 14px, with one 40px headline per screen, 36px on a phone, because the call is the reason for the visit. Everything else stays small. Controls are 28px with a mouse. With a finger they take 44px but look 32px. We don't copy its weight: Linear's home page loads over 1 MB of compressed JavaScript.

Motion only shows what changed. In the month's chart every day is the same mark, a dot for the demand in a bar as tall as what isn't known yet, so a forecast bar shrinks onto the day's result and the high climbs in a replay. Any key or click interrupts it. A tap answers first and the charts follow.

A site's numbers are words in a sentence. Tapping one opens its slider. There is one site: set on any screen, it holds on all of them, and it travels in the link.

A slider or chart answers a finger anywhere on it, not only on its thumb, and ignores one that is scrolling past.

Everything can be done from the keyboard, and the `⌘K` or `Ctrl K` menu lists it all with its shortcuts.

## Honesty

| Rule                                                                                                                         | Check                    |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Every screen with a dollar figure is labelled Backtest, Live, Test, Replay or Estimate at the top                            | `page.spec.ts`           |
| Numbers are imported from `reports/` or the call log, never typed                                                            | A person                 |
| A chance always stands next to the likely saving and the cost                                                                | A person                 |
| The amber part of a range is never called the chance. The chance is corrected afterwards, the ranges aren't                  | A person                 |
| An amount under the new rules is a range until the utility's rate is set, and the page says the real one can land outside it | `bill.test.ts`, a person |
| The rates for the grid charge match the ones read by hand from Oncor's own sheets                                            | `bill.test.ts`           |
| Pointing at a day that hasn't happened shows only what was known that evening                                                | `page.spec.ts`           |
| The numbers the page works out itself match `reports/backtest.json`                                                          | `policy.test.ts`         |
| No red or green verdicts. Red marks only a missed month, always with its own shape and words                                 | A person                 |
| Open-Meteo is credited, and the page says it has no tie to ERCOT                                                             | `page.spec.ts`           |
| A replayed day shows nothing that came after its minute: not the price, not the cause, not the end of a jump                 | A person                 |
| No emoji, em dashes or sales words                                                                                           | `page.spec.ts`           |

## Code

| Rule                                                                                       | Check                              |
| ------------------------------------------------------------------------------------------ | ---------------------------------- |
| Strict types, no `any`, no `!`, no silenced errors                                         | tsc, oxlint                        |
| Rules of React, including no state copied to state in an effect                            | oxlint                             |
| No fetching outside `src/data/load.ts`, no browser storage, inline styles or raw HTML      | oxlint, the page's security policy |
| Functions under 60 lines, complexity 8 at most, no import cycles                           | oxlint                             |
| No unused files, exports or packages                                                       | knip                               |
| Exact versions, a locked install, nothing published in the last 7 days, no install scripts | pnpm                               |

## Budgets

| What                                                     | Limit  | Check           |
| -------------------------------------------------------- | ------ | --------------- |
| JavaScript of the first visit, compressed                | 90 kB  | size-limit      |
| CSS of the first visit, compressed                       | 8 kB   | size-limit      |
| Code of the Now screen, loaded when opened, compressed   | 12 kB  | size-limit      |
| Code of the bill screen, loaded when opened, compressed  | 7 kB   | size-limit      |
| Code of the Rates screen, loaded when opened, compressed | 4 kB   | size-limit      |
| Recorded days of the Now screen, compressed              | 20 kB  | size-limit      |
| HTML, compressed                                         | 20 kB  | size-limit      |
| Record of every day, compressed                          | 25 kB  | size-limit      |
| Hours of the first month, compressed                     | 6 kB   | size-limit      |
| Largest paint                                            | 2 s    | `speed.spec.ts` |
| Slowest reaction to input                                | 100 ms | `speed.spec.ts` |
| Layout shift                                             | 0.02   | `speed.spec.ts` |

The last three run with the processor slowed four times on a 1.6 Mbps connection, after every other test. The page is visited five times: the worst paint and shift count, and the middle visit's slowest input, because a busy computer can add half to one visit. They are stricter than Google's [good scores](https://web.dev/articles/defining-core-web-vitals-thresholds) of 2.5 s, 200 ms and 0.1, because a lab run is kinder than real life.

## Access

WCAG 2.2 AA, checked by axe in light and dark, on phone and desktop. Also checked: no sideways scroll at 320 pixels, every control reachable by keyboard with a visible outline, the same words without JavaScript, and controls big enough for a thumb.

## Live prices

| Rule                                                                                                 | Check                               |
| ---------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Now opens on this minute in Texas, labelled Live. Anything earlier says Replay                       | `livePrices.spec.ts`                |
| It asks for a price about once for each price run, and not while the page is in the background       | `livePrices.spec.ts`, a person      |
| After 15 minutes without a new price it says so, gives no advice on price and turns the site back on | `now.test.ts`, `livePrices.spec.ts` |
| Without live prices it says so and replays a recorded day                                            | `page.spec.ts`                      |

## What a person checks

1. The first screen answers "switch off tomorrow, and why?" with no scrolling on a laptop.
2. One thing leads on each screen. Squint: if two things compete, quieten one.
3. Spacing and alignment look right on a real iPhone in Safari, which the checks don't cover.
4. VoiceOver reads the label, the call and the chance in a sensible order.
5. The rules marked "a person" above.

## Live calls

The build reads `ledger/calls.jsonl` and keeps the last 62 calls for the page. Without a log, only the backtest shows.

| Rule                                                                                                        | Check                          |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------ |
| A plain link opens the newest call, labelled Live                                                           | `live.spec.ts`                 |
| Its words follow the clock in Texas: tomorrow, today, "Out of date" once its hours are over                 | `live.test.ts`, `live.spec.ts` |
| At 10 PM without a call for the next day, the page says "No call" and shows no advice                       | `live.test.ts`, `live.spec.ts` |
| A log that doesn't load is said, and a replayed evening never passes for a live one                         | `live.spec.ts`                 |
| A past day's line stops at its last measured hour. Without logged hours it is a dot at its highest hour     | `live.test.ts`                 |
| Live calls are never counted into the backtest, and missed evenings are counted                             | `live.spec.ts`                 |
| An open month's highest day is never called caught or missed. A day that was beaten is final                | `liveMonths.test.ts`           |
| A day whose estimated hours come close to the month's high waits until they are measured                    | `liveMonths.test.ts`           |
| An evening without a call is listed. A peak on one is missed, one before the first call doesn't count       | `liveMonths.test.ts`           |
| Without JavaScript the page stays a replayed evening, because plain HTML can't know that a call has expired | A person                       |

A call can't be right or wrong the next day, because a monthly peak is only known once the month is over. What is certain earlier is that a day another day has beaten isn't the peak. So a beaten day gets its final word at once, and the highest day so far stays open.

Still to come: the opponent's result next to each finished live month. `peakcall score` gives it until then.
