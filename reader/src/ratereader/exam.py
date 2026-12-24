import json
from dataclasses import dataclass
from typing import Literal

from ratereader.answers import Answer, Kind, Value, squash
from ratereader.documents import ROOT
from ratereader.reader import Reading

type Outcome = Literal["right", "other line", "missed", "wrong"]


@dataclass(frozen=True)
class Question:
    id: str
    document: str
    question: str
    kind: Kind
    answer: Value | None
    page: int | None = None
    evidence: str | None = None


def load_questions(name: str) -> list[Question]:
    lines = (ROOT / "questions" / f"{name}.jsonl").read_text().splitlines()
    return [Question(**json.loads(line)) for line in lines]


def grade(question: Question, reading: Reading) -> Outcome:
    """Right means the right fact and the line that proves it.

    A wrong answer can cost money. A missed one only sends the person back to the document.
    """
    if reading.answer is None:
        return "right" if question.answer is None else "missed"
    if question.answer is None or reading.answer.value != question.answer:
        return "wrong"
    return "right" if _same_line(question, reading.answer) else "other line"


def _same_line(question: Question, answer: Answer) -> bool:
    expected, quoted = squash(question.evidence or ""), squash(answer.quote)
    return answer.page == question.page and (expected in quoted or quoted in expected)
