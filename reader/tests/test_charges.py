import pytest

from ratereader.charges import missing_charge

SECTION = [
    "Secondary Service",
    "Metering Charge",
    "Large sites  $86.69 per month",
    "Transmission System Charge",
    "Large sites  $0.00 per 4CP kW",
    "Distribution System  Charge  $4.89 per kW",
]


@pytest.mark.parametrize(
    ("charge", "quoted"),
    [("Metering Charge", 2), ("Transmission System Charge", 4), ("Distribution System Charge", 5)],
)
def test_a_line_under_its_own_charge_passes(charge: str, quoted: int) -> None:
    assert missing_charge(f"What is the {charge} for large sites?", SECTION[: quoted + 1]) is None


def test_a_line_under_another_charge_is_noticed() -> None:
    assert missing_charge("What is the Metering Charge for large sites?", SECTION[:5]) == "Metering Charge"


def test_a_charge_the_section_never_names_is_noticed() -> None:
    question = "What is the Transmission Cost Recovery Factor for large sites?"
    assert missing_charge(question, SECTION) == "Transmission Cost Recovery Factor"


def test_long_names_can_be_written_as_initials() -> None:
    question = "What is the Transmission Cost Recovery Factor for large sites?"
    assert missing_charge(question, ["Rider TCRF", "Large sites  $6.26 per 4CP kW"]) is None


def test_a_question_that_names_no_charge_passes() -> None:
    assert missing_charge("From what demand is a site billed on 4CP kW?", SECTION) is None


def test_column_headings_are_not_the_name_of_another_charge() -> None:
    section = [
        "Energy Efficiency Cost Recovery Factors",
        "Factor  Factor",
        "Large sites  $0.000903  $0.000092",
    ]
    assert (
        missing_charge("What is the Energy Efficiency Cost Recovery Factor for large sites?", section) is None
    )
