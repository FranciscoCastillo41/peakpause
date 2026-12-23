# Review instructions

The worst bug here is a call that used information from after it was made. That makes the public record false. It is always Important. The second worst is a dollar figure that is wrong or can't be traced to `reports/`.

- A claim about behaviour needs a file and a line.
- If a bug is part of a pattern, list every case.
- When `backtest.py`, `live.py` or `load_model.py` changes, check that live and replayed calls still see the same inputs at the same lead.
- When `ledger.py` changes, check that logs written before the change still verify.
- Code should read cleanly without help: small functions, one level of detail each, names that say what they do. Flag any comment or docstring that restates the code. The ones that stay explain a reason the code can't show.
- Skip lockfiles and anything `scripts/check.sh` already checks. At most five style notes.
