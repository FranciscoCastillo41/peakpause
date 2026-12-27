# Checks

- The forecast: `bash scripts/check.sh`
- The public page: `cd site && pnpm install && pnpm check`, rules in `site/STANDARDS.md`
- The agent and the job it pauses: `bash agent/check.sh` and `bash train/check.sh`, rules in `agent/STANDARDS.md`
- The failure test: `bash drill/check.sh`. Its rules in `drill/RULES.md` were fixed before the first run, so never change one to make a score better
- The live price reader: `cd prices && pnpm install && pnpm check`
- The rate reader: `bash reader/check.sh`, rules in `reader/STANDARDS.md`. All three sealed sets in `questions/` had their one run and are practice now, so never quote a second score from them
- One test file: `cd forecast && uv run pytest tests/test_policy.py`
- Real data, about a minute the first time: `cd forecast && uv run peakcall fetch`

# What the code can't tell you

- Reasons for the main choices are in `docs/decisions.md`, open problems in `docs/known-gaps.md`. Update them in the same change, and delete a gap's row once it is fixed.
- Call times assume the evening before. A change that lets a call use anything published later makes the public record worthless, even if every score improves.
- `reports/backtest.json` and any number in the README come from `peakcall backtest`. Never type one by hand.
- Peak forecasting settings were chosen while looking at the 2023 to 2026 backtest. Only live calls count as an unseen test, so say "backtest" whenever you quote it.
- ERCOT's official monthly peak is a half-hour without exports and storage charging. We score the public hourly number, so scores are provisional until ERCOT's report, due 2027-12-01.
- ERCOT's report listing is a website feed with no promise behind it. If it changes shape, fail. A missing call is better than a guessed one.
- ERCOT publishes its forecast every hour. The backtest only has the 14:30 one from EIA's archive, so live calls must read that one too, never a newer one.
- Every weather request names one model. The default blend changes by date and by days ahead, which once made live calls see different weather than the backtest.
- Weather comes from Open-Meteo's free service, which is for non-commercial use and needs a credit on anything public.
- Don't use ERCOT's name or logo as branding. Their terms allow the data, not the mark.
- Comments and docstrings only where they explain something the code can't. Prefer a better name.
- The repository is public, history included. Keep personal details out of code, commits and pull requests.
