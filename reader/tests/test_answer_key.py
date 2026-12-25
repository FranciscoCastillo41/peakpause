from collections import Counter
from functools import cache

import pytest

from ratereader.answers import holds, squash
from ratereader.documents import Line, load_documents, read_pages
from ratereader.exam import Question, load_questions

DOCUMENTS = load_documents()
OPEN, *SEALED = (load_questions(name) for name in ("open", "sealed", "sealed-2", "sealed-3"))
ANSWERED = [
    question for questions in (OPEN, *SEALED) for question in questions if question.answer is not None
]


@cache
def pages(name: str) -> list[list[Line]]:
    return read_pages(DOCUMENTS[name])


def test_a_quarter_of_the_questions_have_no_answer() -> None:
    for questions, unanswered in ((OPEN, 10), *((questions, 5) for questions in SEALED)):
        assert len({question.id for question in questions}) == unanswered * 4
        assert Counter(question.answer is None for question in questions)[True] == unanswered


def test_sealed_questions_use_a_document_of_their_own() -> None:
    earlier = {q.document for q in OPEN}
    for questions in SEALED:
        documents = {q.document for q in questions}
        assert not documents & earlier
        earlier |= documents


@pytest.mark.parametrize("question", ANSWERED, ids=lambda question: question.id)
def test_every_proof_is_on_its_page_and_has_the_answer(question: Question) -> None:
    if not DOCUMENTS[question.document].path.exists():
        pytest.skip("run `uv run ratereader fetch` to check the answers against the documents")
    assert question.proofs
    assert question.answer is not None
    for proof in question.proofs:
        lines = [line.text for line in pages(question.document)[proof.page - 1]]
        assert squash(proof.evidence) in squash("".join(lines))
        # In a table the evidence is the row's label, and the answer is further along the row.
        rows = [line for line in lines if squash(proof.evidence) in squash(line)]
        assert any(holds(text, question.kind, question.answer) for text in [proof.evidence, *rows])
