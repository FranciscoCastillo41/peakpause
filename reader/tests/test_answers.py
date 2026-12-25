import pytest

from ratereader.answers import Kind, Value, holds, other_unit


@pytest.mark.parametrize(
    ("quote", "kind", "value"),
    [
        ("Oct. 4,2026  0.021669  6.260839", "number", 6.260839),
        ("an estimate of $1,250.50 per year", "number", 1250.5),
        ("Transmission Service  12,71852006%", "number", 12.71852006),
        ("greater than 700 kW", "number", 700.0),
        ("June, July, August and September", "months", ["June", "July", "August", "September"]),
        ("the months ofJune and J uly", "months", ["July", "June"]),
        ("Effective Date: Sept. 1,2025", "date", "2025-09-01"),
        ("Effective Date: 08/01/26", "date", "2026-08-01"),
        ("May 1, 2023", "date", "2023-05-01"),
    ],
)
def test_finds_the_value_as_scans_write_it(quote: str, kind: Kind, value: Value) -> None:
    assert holds(quote, kind, value)


@pytest.mark.parametrize(
    ("quote", "kind", "value"),
    [
        ("6.260839", "number", 6.26),
        ("6.260839", "number", 260839.0),
        ("a fee of $12,718", "number", 12.718),
        ("no numbers here", "number", 0.0),
        ("June, July, August and September", "months", ["June", "July", "August"]),
        ("June and July", "months", ["June", "July", "August"]),
        ("September 1, 2025", "date", "2025-01-09"),
        ("February 30, 2025", "date", "2025-02-30"),
        ("Section 12, 2025", "date", "2025-12-01"),
    ],
)
def test_refuses_a_value_the_quote_does_not_have(quote: str, kind: Kind, value: Value) -> None:
    assert not holds(quote, kind, value)


@pytest.mark.parametrize(
    ("question", "quote", "value"),
    [
        ("What percentage is the allocation?", "Primary Service  $4.032  per 4CP kW", 4.032),
        ("What is the charge, in dollars?", "Primary Service  9.307 %", 9.307),
    ],
)
def test_dollars_and_percentages_are_not_mixed_up(question: str, quote: str, value: float) -> None:
    assert other_unit(question, quote, value)
    assert other_unit(question, "Primary Service  4.032 and 9.307", value) is None


def test_a_percentage_beside_dollars_passes() -> None:
    assert other_unit("What percentage is added?", "$4.032 plus 9.307%", 9.307) is None
