# Standards for the public page

A rule here is either enforced by a check or listed under [What a person checks](#what-a-person-checks). If a change can't meet a rule, change the rule in its own pull request and say why. Never loosen a check to get a change through.

`pnpm check` runs everything. Until the page exists, it runs on a sample sheet (`pnpm dev`, then `/sample.html`) that holds every part the page may use. `tests/gates.test.ts` feeds the linters broken code, so switching off one of the rules it covers fails the build too.

## Decisions

- **React and TypeScript, turned into plain HTML at build time.** React is 68 kB of the page's JavaScript before we write a line, so the page must be complete without it. JavaScript only adds the calculator.
- **The browser never fetches data.** The build reads the call log and `reports/`, and the evening commit rebuilds the page. The page's security policy blocks every other connection, so a visitor is never tracked and an outage elsewhere can't break the page.
- **No component library, CSS framework, state library or chart library.** One page with one form doesn't need them. A new runtime dependency needs its size and reason in the pull request.
- **Phone first.** Styles start at 320 pixels wide and grow at 40rem and 64rem.

## Look

The ideas come from [Linear's](https://linear.app/now/behind-the-latest-design-refresh) [writing](https://linear.app/now/how-we-redesigned-the-linear-ui) about its own redesigns. We take the discipline, not the brand: no Linear purple, logo, copy or layouts.

| Linear's idea                                          | Our rule                                                                                     | Check                            |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------- | -------------------------------- |
| Not everything carries equal weight                    | One accent color, used only for links, focus and the main action                             | A person                         |
| Structure is felt, not seen                            | Space first, then a step in lightness, then a 1px line. No shadows, gradients, blur or glass | stylelint                        |
| A theme comes from a few values in an even color space | Every color is a light and dark OKLCH pair in `src/tokens.css`. No raw color anywhere else   | stylelint, `tokens.test.ts`      |
| Neutral, slightly warm greys                           | Greys stay at hue 85 and almost no color                                                     | A person                         |
| Strong text contrast in both themes                    | Text 4.5:1 and control edges 3:1 on every background                                         | `tokens.test.ts`, axe            |
| Consistent sizes and alignment                         | Sizes, spaces, weights and corners come from tokens. An unused or unknown token fails        | stylelint, `tokens.test.ts`      |
| Motion is short and consistent                         | 200 ms at most, and none for people who ask for less motion                                  | `tokens.test.ts`, `page.spec.ts` |
| Fewer icons, smaller                                   | An icon only where it carries meaning, always beside its word                                | A person                         |

Heading sizes, weights, corners and motion follow what Linear's home page used on 2026-12-23: a 44px headline at weight 590, 6 and 8px corners, mostly 100 to 160 ms. We don't copy its weight: that page loads over 1 MB of compressed JavaScript.

Two more things we don't copy, because Linear is an app people use all day and this is a page people open once on a phone: dense 13px text and keyboard shortcuts. Body text is 16px and controls are at least 44px.

## Honesty

| Rule                                                                                                   | Check                                        |
| ------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| Every dollar figure sits inside an `Evidence` block that says backtest, live record or made-up example | `page.spec.ts`                               |
| Numbers are imported from `reports/` or the call log, never typed                                      | A person                                     |
| A chance is shown as "about 3 in 10" with the percentage                                               | `Chance` does it. A person checks it is used |
| Pause and run differ by word and shape, never by color alone. No red or green verdicts                 | A person                                     |
| Open-Meteo is credited, and the page says it has no tie to ERCOT                                       | `page.spec.ts`                               |
| No emoji, em dashes or sales words                                                                     | `page.spec.ts`                               |

## Code

| Rule                                                                                       | Check                              |
| ------------------------------------------------------------------------------------------ | ---------------------------------- |
| Strict types, no `any`, no `!`, no silenced errors                                         | tsc, oxlint                        |
| Rules of React, including no state copied to state in an effect                            | oxlint                             |
| No fetching, browser storage, inline styles or raw HTML                                    | oxlint, the page's security policy |
| Functions under 60 lines, complexity 8 at most, no import cycles                           | oxlint                             |
| No unused files, exports or packages                                                       | knip                               |
| Exact versions, a locked install, nothing published in the last 7 days, no install scripts | pnpm                               |

## Budgets

| What                      | Limit  | Check          |
| ------------------------- | ------ | -------------- |
| JavaScript, compressed    | 90 kB  | size-limit     |
| CSS, compressed           | 8 kB   | size-limit     |
| HTML, compressed          | 20 kB  | size-limit     |
| Largest paint             | 2 s    | `page.spec.ts` |
| Slowest reaction to input | 100 ms | `page.spec.ts` |
| Layout shift              | 0.02   | `page.spec.ts` |

The last three run with the processor slowed four times on a 1.6 Mbps connection. They are stricter than Google's [good scores](https://web.dev/articles/defining-core-web-vitals-thresholds) of 2.5 s, 200 ms and 0.1, because a lab run is kinder than real life.

## Access

WCAG 2.2 AA, checked by axe in light and dark, on phone and desktop. Also checked: no sideways scroll at 320 pixels, every control reachable by keyboard with a visible outline, the same words without JavaScript, and controls big enough for a thumb.

## What a person checks

1. The first screen answers "pause or run tomorrow, and how sure?" with no scrolling on a phone.
2. One thing leads on each screen. Squint: if two things compete, quieten one.
3. Spacing and alignment look right on a real iPhone in Safari, which the checks don't cover.
4. VoiceOver reads the call, the chance and the evidence label in a sensible order.
5. The rules marked "a person" above.

## Checks to add with the page

- Point `page.spec.ts` at the page as well as the sample sheet.
- A test that moves the clock: after its window, a call must say "Out of date", even when the page was built before that. A missing call says "No call".
- Screenshots in light and dark, compared on every change.
