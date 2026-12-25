from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from ratereader.answers import VALUE_SCHEMAS, Answer, Kind, Value, holds, other_unit
from ratereader.charges import missing_charge
from ratereader.customers import other_customers
from ratereader.documents import Line
from ratereader.search import best_lines, section_start
from ratereader.tables import heading_over, mismatch, number_cells

LONGEST_QUOTE_LINES = 4
NEARBY_LINES = 3
MOST_RETRIES = 3

type Model = Callable[[str, dict[str, Any]], dict[str, Any]]

INSTRUCTIONS = """\
Answer the question using only the numbered lines above. They come from scans, so expect odd spaces and \
misread letters.
- The lines may not hold the answer. Then set found to false. A related number is not an answer.
- first_line and last_line: the numbers of the fewest lines that prove the answer, usually one line.
- In a table, each number has its column in brackets. The columns are described above the rows.
- Write dates as year-month-day."""
RETRY = "\n\nAn answer was thrown away because {}. Look again, or set found to false."


@dataclass(frozen=True)
class Reading:
    answer: Answer | None
    thrown_away: str | None = None


def read(question: str, kind: Kind, pages: list[list[Line]], model: Model) -> Reading:
    """The model only points at lines. The quote is copied from the document here, so it can't be made up."""
    lines = best_lines(question, pages)
    prompt, schema = _prompt(question, lines), _schema(kind, len(lines))
    reading = _check(model(prompt, schema), question, kind, lines, pages)
    for _ in range(MOST_RETRIES):
        if reading.thrown_away is None:
            break
        prompt += RETRY.format(reading.thrown_away)
        reading = _check(model(prompt, schema), question, kind, lines, pages)
    return reading


def _check(
    reply: dict[str, Any], question: str, kind: Kind, lines: list[Line], pages: list[list[Line]]
) -> Reading:
    if not reply["found"]:
        return Reading(None)
    first, last, value = reply["first_line"], reply["last_line"], reply["value"]
    if not 1 <= first <= last <= len(lines):
        return Reading(None, "it pointed at no single passage")
    proof = _proof(lines, range(first - 1, last), kind, value)
    if not proof:
        return Reading(None, f"it pointed at lines without {value}")
    quote = "\n".join(line.text for line in proof)
    heading = _heading(value, proof)
    if kind == "number" and (problem := _problem(question, value, proof, heading, pages)):
        return Reading(None, f"{value} is {problem}")
    return Reading(Answer(value, proof[0].page, quote, heading))


def _problem(
    question: str, value: float, proof: list[Line], heading: str | None, pages: list[list[Line]]
) -> str | None:
    """Why a number that is in the document still answers another question."""
    quote = "\n".join(line.text for line in proof)
    above = _down_to(proof[-1], pages)
    if heading and (difference := mismatch(question, quote, heading)):
        return difference
    if charge := missing_charge(question, above):
        return f"not listed under the {charge}"
    # Under a column heading, the lines above are about other tables.
    return other_customers(question, above[-1:] if heading else above) or other_unit(question, quote, value)


def _down_to(line: Line, pages: list[list[Line]]) -> list[str]:
    page = line.page - 1
    section = [above for number in range(section_start(pages, page), page + 1) for above in pages[number]]
    end = next(number for number, above in enumerate(section) if above is line)
    return [above.text for above in section[: end + 1]]


def _proof(lines: list[Line], pointed_at: range, kind: Kind, value: Value) -> list[Line] | None:
    """The lines pointed at, or else the closest line with the value.

    Small models often point at a whole paragraph, or at a table's heading instead of the row below it.
    """
    if len(pointed_at) > LONGEST_QUOTE_LINES and kind == "yes_no":
        return None  # any line would pass, because a yes or no isn't in the words
    nearby = sorted(
        range(max(0, pointed_at.start - NEARBY_LINES), min(len(lines), pointed_at.stop + NEARBY_LINES)),
        key=lambda number: min(abs(number - pointed) for pointed in pointed_at),
    )
    page = lines[pointed_at.start].page
    whole = [lines[number] for number in pointed_at]
    single = [[lines[number]] for number in nearby]
    for passage in [whole, *single] if len(whole) <= LONGEST_QUOTE_LINES else single:
        on_one_page = all(line.page == page for line in passage)
        if on_one_page and holds("\n".join(line.text for line in passage), kind, value):
            return passage
    return None


def _heading(value: Value, proof: list[Line]) -> str | None:
    if not isinstance(value, float):
        return None
    headings = (heading_over(value, line.text, line.columns) for line in proof)
    return next(filter(None, headings), None)


def _prompt(question: str, lines: list[Line]) -> str:
    shown: list[str] = []
    above: Line | None = None
    for number, line in enumerate(lines, 1):
        if above is None or line.page != above.page:
            shown.append(f"--- page {line.page} ---")
        if line.columns and not (above and above.columns):
            shown.extend(f"[{column.number}] = {column.heading}" for column in line.columns)
        shown.append(f"{number}| {number_cells(line.text, line.columns) if line.columns else line.text}")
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
