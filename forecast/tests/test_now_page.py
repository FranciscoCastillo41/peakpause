import pandas as pd

from peakcall.now_page import ZONES, count_jumps


def test_a_jump_counts_once_at_its_full_length_and_only_inside_the_history() -> None:
    south = [20, 50, 50, 50, 20, 50, 20, 120]
    quarters = pd.DataFrame(
        dict.fromkeys(ZONES, 0) | {"south": south, "day": ["2025-06-01"] * 7 + ["2026-12-22"]}
    )
    counts = count_jumps(quarters)
    assert counts["south40"][:4] == [1, 0, 1, 0]
    assert sum(counts["south100"]) == 0
    assert sum(counts["west40"]) == 0
