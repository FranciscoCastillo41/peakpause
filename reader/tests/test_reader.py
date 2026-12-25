from typing import Any

import pytest

from ratereader.answers import Kind, Value
from ratereader.documents import Line
from ratereader.reader import LONGEST_QUOTE_LINES, MOST_RETRIES, Model, Reading, read
from ratereader.tables import Column

COLUMNS = (Column(1, "Secondary Service ($/4CP kW)"), Column(2, "Transmission Service ($/4CP kW)"))
PAGES = [
    [
        Line(1, "Transmission Charge"),
        Line(1, "Oct. 4, 2026  6.536625  6.260839", COLUMNS),
        Line(1, "Billed on the average of June, July, August and September."),
        Line(1, "Applies above 700 kW."),
        Line(1, "The access rate is $26.870832 per kW."),
        Line(1, "Bills are due in 35 days."),
    ],
    [Line(2, "The charge starts October 4, 2026.")],
]


def pointing_at(first: int, last: int, value: Value) -> Model:
    return lambda _prompt, _schema: {"found": True, "first_line": first, "last_line": last, "value": value}


def ask(model: Model, kind: Kind = "number") -> Reading:
    return read("What is the transmission charge?", kind, PAGES, model)


def test_the_quote_comes_from_the_document() -> None:
    answer = ask(pointing_at(2, 2, 6.260839)).answer
    assert answer
    assert (answer.page, answer.quote) == (1, "Oct. 4, 2026  6.536625  6.260839")


def test_the_heading_shows_which_column_was_read() -> None:
    answer = ask(pointing_at(2, 2, 6.536625)).answer
    assert answer
    assert answer.heading == "Secondary Service ($/4CP kW)"


def test_pointing_at_a_paragraph_quotes_its_line_with_the_value() -> None:
    answer = ask(pointing_at(1, LONGEST_QUOTE_LINES + 1, 700)).answer
    assert answer
    assert answer.quote == "Applies above 700 kW."


def test_a_yes_from_a_whole_paragraph_is_thrown_away() -> None:
    assert ask(pointing_at(1, LONGEST_QUOTE_LINES + 1, True), "yes_no").answer is None
    assert ask(pointing_at(1, 1, True), "yes_no").answer


def test_pointing_at_the_heading_quotes_the_row_below_it() -> None:
    answer = ask(pointing_at(1, 1, 6.260839)).answer
    assert answer
    assert answer.quote == "Oct. 4, 2026  6.536625  6.260839"


def test_a_value_on_the_next_page_is_not_the_one_pointed_at() -> None:
    assert ask(pointing_at(6, 6, "2026-10-04"), "date").answer is None


def test_a_whole_number_is_still_a_number() -> None:
    answer = ask(pointing_at(4, 4, 700)).answer
    assert answer
    assert answer.value == 700


def test_not_found_gives_no_answer() -> None:
    assert ask(lambda _prompt, _schema: {"found": False}) == Reading(None)


@pytest.mark.parametrize(
    ("first", "last"),
    [
        (3, 2),
        (0, 0),
        (99, 99),
    ],
    ids=["backwards", "before the first line", "after the last line"],
)
def test_pointing_at_no_single_passage_is_thrown_away(first: int, last: int) -> None:
    reading = ask(pointing_at(first, last, 6.260839))
    assert reading.answer is None
    assert reading.thrown_away


def test_a_value_its_line_does_not_have_is_thrown_away() -> None:
    reading = ask(pointing_at(6, 6, 6.260839))
    assert reading.answer is None
    assert reading.thrown_away == "it pointed at lines without 6.260839"


def test_the_model_sees_numbered_lines_pages_and_columns() -> None:
    prompts: list[str] = []

    def model(prompt: str, _schema: dict[str, Any]) -> dict[str, Any]:
        prompts.append(prompt)
        return {"found": False}

    ask(model)
    assert "--- page 1 ---\n1| Transmission Charge\n[1] = Secondary Service" in prompts[0]
    assert "2| Oct. 4, 2026  [1] 6.536625  [2] 6.260839" in prompts[0]
    assert "5| The access rate is $26.870832 per kW." in prompts[0]
    assert "--- page 2 ---\n7| The charge starts" in prompts[0]


def test_the_model_can_only_point_at_lines_it_was_shown() -> None:
    schemas: list[dict[str, Any]] = []

    def model(_prompt: str, schema: dict[str, Any]) -> dict[str, Any]:
        schemas.append(schema)
        return {"found": False}

    ask(model)
    assert schemas[0]["anyOf"][0]["properties"]["last_line"]["maximum"] == 7


def test_a_number_from_another_dates_row_is_thrown_away() -> None:
    reading = read("What is the charge from August 1, 2026?", "number", PAGES, pointing_at(2, 2, 6.260839))
    assert reading == Reading(
        None,
        "6.260839 is for 2026-10-04, not 2026-08-01",
    )


def test_a_thrown_away_answer_is_tried_again_with_the_reason() -> None:
    prompts: list[str] = []
    replies = iter([pointing_at(6, 6, 6.260839), pointing_at(2, 2, 6.260839)])

    def model(prompt: str, schema: dict[str, Any]) -> dict[str, Any]:
        prompts.append(prompt)
        return next(replies)(prompt, schema)

    assert ask(model).answer
    assert "it pointed at lines without 6.260839" in prompts[1]


def test_not_found_is_taken_at_its_word() -> None:
    calls: list[str] = []

    def model(prompt: str, _schema: dict[str, Any]) -> dict[str, Any]:
        calls.append(prompt)
        return {"found": False}

    ask(model)
    assert len(calls) == 1


def test_gives_up_after_the_last_retry() -> None:
    calls: list[str] = []

    def model(prompt: str, schema: dict[str, Any]) -> dict[str, Any]:
        calls.append(prompt)
        return pointing_at(6, 6, 6.260839)(prompt, schema)

    assert ask(model).answer is None
    assert len(calls) == 1 + MOST_RETRIES


def test_a_number_listed_under_another_charge_is_thrown_away() -> None:
    reading = read("What is the Metering Charge?", "number", PAGES, pointing_at(4, 4, 700))
    assert reading == Reading(None, "700 is not listed under the Metering Charge")


def test_a_number_for_other_customers_is_thrown_away() -> None:
    pages = [
        [Line(1, "Secondary Service  $4.501 per 4CP kW"), Line(1, "Transmission Service  $4.032 per 4CP kW")]
    ]
    reading = read("What is the rate for Transmission Service?", "number", pages, pointing_at(1, 1, 4.501))
    assert reading == Reading(None, "4.501 is for Secondary Service, not Transmission Service")


def test_dollars_are_thrown_away_when_the_question_asks_for_a_percentage() -> None:
    reading = read("What percentage is the access rate?", "number", PAGES, pointing_at(5, 5, 26.870832))
    assert reading == Reading(None, "26.870832 is in dollars, not a percentage")
