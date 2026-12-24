from collections import Counter
from functools import cache

import pytest

from ratereader.answers import holds, squash
from ratereader.documents import Line, load_documents, read_pages
from ratereader.exam import Question, load_questions

DOCUMENTS = load_documents()
OPEN, SEALED = load_questions("open"), load_questions("sealed")
ANSWERED = [question for question in OPEN + SEALED if question.answer is not None]


@cache
def pages(name: str) -> list[list[Line]]:
    return read_pages(DOCUMENTS[name])


def test_sixty_questions_with_fifteen_that_have_no_answer() -> None:
    assert (len(OPEN), len(SEALED)) == (40, 20)
    assert len({question.id for question in OPEN + SEALED}) == 60
    assert Counter(question.answer is None for question in OPEN + SEALED)[True] == 15


def test_the_sealed_document_is_in_no_open_question() -> None:
    assert not {q.document for q in OPEN} & {q.document for q in SEALED}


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
