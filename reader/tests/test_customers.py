import pytest

from ratereader.customers import other_customers

SECTION = [
    "Residential  $0.011113  per kWh",
    "Secondary Service Less Than or Equal to 10 kW  $0.006009  per kWh",
    "Secondary Service Greater Than 10 kW",
    "4CP  $4.501  per 4CP kW",
    "Primary Service",
    "4CP  $4.509  per 4CP kW",
    "Transmission Service  $4.032  per 4CP kW",
]


def asked(customers: str, quoted: int) -> str | None:
    return other_customers(f"What is the factor for {customers}, in dollars?", SECTION[: quoted + 1])


@pytest.mark.parametrize(
    ("customers", "quoted"),
    [
        ("Secondary Service less than or equal to 10 kW", 1),
        ("Secondary Service greater than 10 kW", 3),
        ("Secondary customers", 3),
        ("Primary Service", 5),
        ("Transmission Service", 6),
    ],
)
def test_a_row_for_the_customers_asked_about_passes(customers: str, quoted: int) -> None:
    assert asked(customers, quoted) is None


@pytest.mark.parametrize(
    ("customers", "quoted"),
    [
        ("Transmission Service", 3),
        ("Transmission Service", 5),
        ("Primary Service", 6),
        ("Secondary Service greater than 10 kW", 1),
    ],
)
def test_a_row_for_other_customers_is_noticed(customers: str, quoted: int) -> None:
    assert asked(customers, quoted)


def test_a_row_with_a_rate_is_no_heading_for_the_next_one() -> None:
    assert other_customers("What is the factor for Primary Service?", [SECTION[0], "4CP  $4.509"]) is None


def test_charges_named_after_a_group_are_not_customers() -> None:
    lines = ["Transmission Cost Recovery Factor", "4CP  $4.509"]
    assert other_customers("What is the factor for Primary Service?", lines) is None


def test_a_question_that_names_no_customers_passes() -> None:
    assert other_customers("What is the Transmission Charge?", SECTION) is None
