import pytest

from ratereader.answers import Answer, Value
from ratereader.exam import Outcome, Proof, Question, grade
from ratereader.reader import Reading

ASKED = Question(
    "q", "doc", "How high?", "number", 700, (Proof(3, "greater than 700 kW"), Proof(9, "at least 700 kW"))
)
NOT_THERE = Question("q", "doc", "How wide?", "number", None, ())


def answered(value: Value, page: int = 3, quote: str = "sites greaterthan 700 kW") -> Reading:
    return Reading(Answer(value, page, quote))


@pytest.mark.parametrize(
    ("question", "reading", "outcome"),
    [
        (ASKED, answered(700), "right"),
        (ASKED, answered(700, quote="700 kW"), "right"),
        (ASKED, answered(700, page=9, quote="at least 700 kW"), "right"),
        (ASKED, answered(700, page=9), "other line"),
        (ASKED, answered(700, page=4), "other line"),
        (ASKED, answered(700, quote="fee of 700 dollars"), "other line"),
        (ASKED, answered(800), "wrong"),
        (ASKED, Reading(None), "missed"),
        (ASKED, Reading(None, "pointed at lines without 700"), "missed"),
        (NOT_THERE, Reading(None), "right"),
        (NOT_THERE, answered(700), "wrong"),
    ],
)
def test_grade(question: Question, reading: Reading, outcome: Outcome) -> None:
    assert grade(question, reading) == outcome
