from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from ratereader.answers import VALUE_SCHEMAS, Answer, Kind, Value, holds
from ratereader.documents import Line
from ratereader.search import best_lines
from ratereader.tables import heading_over, number_cells

LONGEST_QUOTE_LINES = 4

type Model = Callable[[str, dict[str, Any]], dict[str, Any]]

INSTRUCTIONS = """\
Answer the question using only the numbered lines above. They come from scans, so expect odd spaces and \
misread letters.
- The lines may not hold the answer. Then set found to false. A related number is not an answer.
- first_line and last_line: the numbers of the fewest lines that prove the answer, usually one line.
- In a table, each number has its column in brackets. The columns are described above the rows.
- Write dates as year-month-day."""


@dataclass(frozen=True)
class Reading:
    answer: Answer | None
    thrown_away: str | None = None


def read(question: str, kind: Kind, pages: list[list[Line]], model: Model) -> Reading:
    """The model only points at lines. The quote is copied from the document here, so it can't be made up."""
    lines = best_lines(question, pages)
    reply = model(_prompt(question, lines), _schema(kind, len(lines)))
    if not reply["found"]:
        return Reading(None)
    proof = lines[reply["first_line"] - 1 : reply["last_line"]]
    quote = "\n".join(line.text for line in proof)
    if not 0 < len(proof) <= LONGEST_QUOTE_LINES or len({line.page for line in proof}) > 1:
        return Reading(None, "pointed at no single passage")
    if not holds(quote, kind, reply["value"]):
        return Reading(None, f"pointed at lines without {reply['value']}")
    return Reading(Answer(reply["value"], proof[0].page, quote, _heading(reply["value"], proof)))


def _heading(value: Value, proof: list[Line]) -> str | None:
    if not isinstance(value, float):
        return None
    headings = (heading_over(value, line.text, line.headings) for line in proof)
    return next(filter(None, headings), None)


def _prompt(question: str, lines: list[Line]) -> str:
    shown: list[str] = []
    above: Line | None = None
    for number, line in enumerate(lines, 1):
        if above is None or line.page != above.page:
            shown.append(f"--- page {line.page} ---")
        if line.headings and not (above and above.headings):
            shown.extend(f"[{column}] = {heading}" for column, heading in enumerate(line.headings, 1))
        shown.append(f"{number}| {number_cells(line.text) if line.headings else line.text}")
        above = line
    return "\n".join([*shown, "", INSTRUCTIONS, "", f"Question: {question}"])


def _schema(kind: Kind, line_count: int) -> dict[str, Any]:
    line = {"type": "integer", "minimum": 1, "maximum": line_count}
    present = {
        "found": {"const": True},
        "first_line": line,
        "last_line": line,
        "value": VALUE_SCHEMAS[kind],
    }
    return {"anyOf": [_object(present), _object({"found": {"const": False}})]}


def _object(properties: dict[str, Any]) -> dict[str, Any]:
    return {
        "type": "object",
        "properties": properties,
        "required": list(properties),
        "additionalProperties": False,
    }
