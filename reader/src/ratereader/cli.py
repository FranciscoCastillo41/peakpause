import argparse
import json
from collections import Counter
from dataclasses import asdict
from functools import cache, partial
from pathlib import Path
from typing import Any

from ratereader import model
from ratereader.documents import ROOT, Line, fetch, load_documents, read_pages
from ratereader.exam import grade, load_questions
from ratereader.reader import read
from ratereader.showcase import showcase

PAGE_FILE = ROOT.parent / "site" / "public" / "data" / "reader.json"


def main() -> None:
    arguments = _parse()
    arguments.run(arguments)


def _parse() -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="ratereader")
    commands = parser.add_subparsers(required=True)
    commands.add_parser("fetch", help="download the documents").set_defaults(run=_fetch)
    exam = commands.add_parser("exam", help="answer a question set and grade it")
    exam.add_argument("questions", choices=["open", "sealed", "sealed-2", "sealed-3"])
    exam.add_argument("--model", required=True, help="the model's name, kept with the result")
    exam.add_argument("--server", default="http://localhost:8080")
    exam.set_defaults(run=_exam)
    page = commands.add_parser("page", help="write the sealed answers for the public page")
    page.add_argument("--model", required=True, help="the model whose results to show")
    page.set_defaults(run=_page)
    return parser.parse_args()


def _fetch(_: argparse.Namespace) -> None:
    for document in load_documents().values():
        fetch(document)
        print(f"{document.name}: {document.title}")


def _exam(arguments: argparse.Namespace) -> None:
    documents = load_documents()

    @cache
    def pages(name: str) -> list[list[Line]]:
        return read_pages(documents[name])

    ask = partial(model.ask, arguments.server, arguments.model)
    results: list[dict[str, Any]] = []
    for question in load_questions(arguments.questions):
        reading = read(question.question, question.kind, pages(question.document), ask)
        outcome = grade(question, reading)
        print(question.id, outcome, reading.thrown_away or "", flush=True)
        results.append({"id": question.id, "outcome": outcome, **asdict(reading)})
    _write_report(
        ROOT / "results" / f"{arguments.questions}-{arguments.model}.json", arguments.model, results
    )


def _page(arguments: argparse.Namespace) -> None:
    PAGE_FILE.write_text(json.dumps(showcase(arguments.model), separators=(",", ":")) + "\n")


def _write_report(path: Path, model_name: str, results: list[dict[str, Any]]) -> None:
    counts = Counter(str(result["outcome"]) for result in results)
    path.parent.mkdir(exist_ok=True)
    path.write_text(json.dumps({"model": model_name, "counts": counts, "results": results}, indent=1) + "\n")
    print(dict(counts))
