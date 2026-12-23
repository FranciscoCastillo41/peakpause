# Checks

- Everything CI runs: `bash scripts/check.sh`
- One test file: `cd forecast && uv run pytest tests/test_policy.py`
- Real data, about a minute the first time: `cd forecast && uv run peakcall fetch`

# What the code can't tell you

- Call times assume the evening before. A change that lets a call use anything published later makes the public record worthless, even if every score improves.
- `reports/backtest.json` and any number in the README come from `peakcall backtest`. Never type one by hand.
- Peak forecasting settings were chosen while looking at the 2023 to 2026 backtest. Only live calls count as an unseen test, so say "backtest" whenever you quote it.
- ERCOT's official monthly peak is a half-hour without exports and storage charging. We score the public hourly number, so scores are provisional until ERCOT's report, due 2027-12-01.
- ERCOT's report listing is a website feed with no promise behind it. If it changes shape, fail. A missing call is better than a guessed one.
- Weather comes from Open-Meteo's free service, which is for non-commercial use and needs a credit on anything public.
- Don't use ERCOT's name or logo as branding. Their terms allow the data, not the mark.
- The commit history goes public later. Keep personal details out of code, commits and pull requests.
