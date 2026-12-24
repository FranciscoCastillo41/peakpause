import json
from dataclasses import dataclass
from typing import Any, Literal

from ratereader.answers import Answer, Kind, Value, squash
from ratereader.documents import ROOT
from ratereader.reader import Reading

type Outcome = Literal["right", "other line", "missed", "wrong"]


@dataclass(frozen=True)
class Proof:
    page: int
    evidence: str


@dataclass(frozen=True)
class Question:
    id: str
    document: str
    question: str
    kind: Kind
    answer: Value | None
    proofs: tuple[Proof, ...]


def load_questions(name: str) -> list[Question]:
    lines = (ROOT / "questions" / f"{name}.jsonl").read_text().splitlines()
    return [_question(json.loads(line)) for line in lines]


def _question(fields: dict[str, Any]) -> Question:
    fields["proofs"] = tuple(Proof(**proof) for proof in fields["proofs"])
    return Question(**fields)


def grade(question: Question, reading: Reading) -> Outcome:
    """Right means the right fact and the line that proves it.

    A wrong answer can cost money. A missed one only sends the person back to the document.
    """
    if reading.answer is None:
        return "right" if question.answer is None else "missed"
    if question.answer is None or reading.answer.value != question.answer:
        return "wrong"
    return "right" if any(_shows(reading.answer, proof) for proof in question.proofs) else "other line"


def _shows(answer: Answer, proof: Proof) -> bool:
    expected, quoted = squash(proof.evidence), squash(answer.quote)
    return answer.page == proof.page and (expected in quoted or quoted in expected)
