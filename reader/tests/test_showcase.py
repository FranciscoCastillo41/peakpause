import pytest

from ratereader.answers import Kind, Value
from ratereader.documents import Line
from ratereader.exam import Proof, Question
from ratereader.showcase import show

PAGES = [[Line(1, text) for text in ("Rates", "Primary Service", "4CP  $4.50", "Lighting  $1", "Notice")]]


def ask(text: str, kind: Kind = "number", answer: Value | None = 4.5) -> Question:
    proofs = () if answer is None else (Proof(1, "4CP $4.50"),)
    return Question("1", "rates", text, kind, answer, proofs)


def missed(question: Question) -> dict[str, object]:
    return show(question, {"answer": None, "outcome": "missed"}, PAGES)


def test_an_answer_comes_with_the_lines_around_its_proof() -> None:
    answer = {"value": 1.0, "page": 1, "quote": "Lighting  $1", "heading": None}
    shown = show(ask("What is it, in dollars per kW?"), {"answer": answer, "outcome": "wrong"}, PAGES)
    assert (shown["said"], shown["key"], shown["page"]) == ("$1.00 per kW", "$4.50 per kW", 1)
    assert [line["text"] for line in shown["lines"] if line["proof"]] == ["Lighting  $1"]
    assert [line.get("value") for line in shown["lines"]] == [None, None, "1", None]
    assert [line["text"] for line in shown["lines"]] == [
        "Primary Service",
        "4CP  $4.50",
        "Lighting  $1",
        "Notice",
    ]


def test_a_missed_answer_comes_with_the_line_it_should_have_found() -> None:
    lines = missed(ask("What is it, in dollars?"))["lines"]
    assert isinstance(lines, list)
    assert {"text": "4CP  $4.50", "proof": True, "value": "4.50"} in lines


def test_without_an_answer_in_the_document_there_are_no_lines() -> None:
    assert "lines" not in missed(ask("What is it?", answer=None))


@pytest.mark.parametrize(
    ("question", "value", "written"),
    [
        ("What is it, in dollars per kWh?", 9.2e-05, "$0.000092 per kWh"),
        ("What is it, in dollars?", 300000, "$300,000.00"),
        ("What percentage is it?", 9.307, "9.307%"),
        ("From what demand, in kW, does it apply?", 700, "700 kW"),
        ("What is the docket number?", 55931, "55931"),
        ("In which months?", ["June", "July"], "June and July"),
        ("On what date?", "2023-10-01", "October 1, 2023"),
        ("Is it allowed?", False, "No"),
    ],
)
def test_answers_are_written_the_way_people_write_them(question: str, value: Value, written: str) -> None:
    answer = {"value": value, "page": 1, "quote": "Notice", "heading": None}
    assert show(ask(question), {"answer": answer, "outcome": "right"}, PAGES)["said"] == written
