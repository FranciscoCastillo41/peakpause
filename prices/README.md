# Live prices

A small program on Cloudflare's free plan that keeps today's five-minute prices, so the page's Now screen can show them. Browsers can't read ERCOT's page from another site, and GitHub's timer is too late for a price that lasts five minutes.

- A timer reads [ERCOT's price page](https://www.ercot.com/content/cdr/html/hb_lz.html) twice in every five minutes and stores each price run once, one entry per day.
- `GET /today` answers with the day so far in Texas: `{"date": "2026-12-25", "runs": [[78616, 9.45, 11.93, 11.3, 11.93]]}`. A run is seconds since midnight, then dollars per MWh in the west, north, south and Houston.

ERCOT [blocks visitors from outside the United States](https://developer.ercot.com/applications/pubapi/known-limits/), and Cloudflare starts timers on idle machines anywhere. So the timer sends the worker a request, which [runs near Dallas](https://developers.cloudflare.com/workers/configuration/placement/). Without this, ERCOT started refusing the reader within ten minutes of its first run.

It takes the price with ERCOT's adder, because that is what a site pays. If the page changes shape, it stores nothing and the failed run shows in Cloudflare's log.

```sh
pnpm install
pnpm check
pnpm dev    # then curl localhost:8787/__scheduled and localhost:8787/today
```

## Limits

| [Free plan](https://developers.cloudflare.com/workers/platform/limits/) | Allowed a day | Used a day                          |
| ----------------------------------------------------------------------- | ------------- | ----------------------------------- |
| Requests                                                                | 100,000       | One for each time an open page asks |
| Writes to the store                                                     | 1,000         | About 288, one for each price run   |

Past a limit Cloudflare stops answering until midnight UTC, and the page falls back to its replay. Nothing is charged unless someone moves the account to a paid plan.

## Deploying

By hand, because connecting Cloudflare to GitHub would let it change this repository's code and settings. Sign in once with `npx wrangler login`, then:

```sh
pnpm check && pnpm run deploy
```

The first version went in through Cloudflare's own editor on December 25, 2026, as one minified file built from this folder. No key is kept in the repository or on GitHub.
