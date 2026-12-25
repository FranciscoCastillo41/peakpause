"""What the public page shows: each sealed question with its answer and the lines around the proof."""

import json
import re
from datetime import date
from decimal import Decimal
from typing import Any

from ratereader.answers import Kind, Value, holds, numbers, squash
from ratereader.documents import ROOT, Document, Line, load_documents, read_pages
from ratereader.exam import Proof, Question, load_questions

SETS = ("sealed", "sealed-2", "sealed-3")
LINES_AROUND = 2


def showcase(model_name: str) -> list[dict[str, Any]]:
    documents = load_documents()
    return [_show_set(name, model_name, documents) for name in SETS]


def _show_set(name: str, model_name: str, documents: dict[str, Document]) -> dict[str, Any]:
    questions = load_questions(name)
    results = json.loads((ROOT / "results" / f"{name}-{model_name}.json").read_text())["results"]
    document = documents[questions[0].document]
    pages = read_pages(document)
    return {
        "company": document.title.partition("'s ")[0],
        "url": document.url,
        "questions": [
            show(question, result, pages) for question, result in zip(questions, results, strict=True)
        ],
    }


def show(question: Question, result: dict[str, Any], pages: list[list[Line]]) -> dict[str, Any]:
    answer = result["answer"]
    shown = {
        "question": question.question,
        "outcome": result["outcome"],
        "said": _write(question.question, answer["value"]) if answer else None,
        "key": _write(question.question, question.answer),
    }
    if answer:
        page: int = answer["page"]
        quote: list[str] = answer["quote"].split("\n")
        first = _find_quote(pages[page - 1], quote)
        proof = range(first, first + len(quote))
        value = answer["value"]
        shown["heading"] = answer["heading"]
    elif question.answer is not None:
        page = question.proofs[0].page
        first = _find_evidence(pages[page - 1], question.proofs[0], question.kind, question.answer)
        proof = range(first, first + 1)
        value = question.answer
    else:
        return shown
    lines = pages[page - 1]
    around = range(max(0, proof.start - LINES_AROUND), min(len(lines), proof.stop + LINES_AROUND))
    return shown | {
        "page": page,
        "lines": [_show_line(lines[number].text, number in proof, value) for number in around],
    }


def _show_line(text: str, proof: bool, value: Value) -> dict[str, Any]:
    line: dict[str, Any] = {"text": text, "proof": proof}
    if proof and isinstance(value, float | int) and not isinstance(value, bool):
        written = (word.strip("$%(),") for word in text.split())
        line["value"] = next((word for word in written if numbers(word) == [value]), None)
    return line


def _find_quote(lines: list[Line], quote: list[str]) -> int:
    texts = [line.text for line in lines]
    return next(n for n in range(len(texts)) if texts[n : n + len(quote)] == quote)


def _find_evidence(lines: list[Line], proof: Proof, kind: Kind, answer: Value) -> int:
    evidence = squash(proof.evidence)
    return next(
        number
        for number, line in enumerate(lines)
        if (evidence in squash(line.text) or squash(line.text) in evidence) and holds(line.text, kind, answer)
    )


def _write(question: str, value: Value | None) -> str | None:
    match value:
        case None:
            return None
        case str():
            return f"{date.fromisoformat(value):%B %-d, %Y}"
        case bool():
            return "Yes" if value else "No"
        case list():
            return " and ".join(value)
        case _:
            return _with_unit(question, Decimal(str(value)).normalize())


def _with_unit(question: str, number: Decimal) -> str:
    if "percent" in question:
        return f"{number:f}%"
    if "in dollars" in question:
        amount = f"${number:,.2f}" if number == round(number, 2) else f"${number:f}"
        per = re.search(r"in dollars( per [^?]+)", question)
        return amount + (per[1] if per else "")
    return f"{number:f} kW" if "in kW" in question else f"{number:f}"
