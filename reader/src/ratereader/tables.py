import itertools
import re
from collections.abc import Sequence
from dataclasses import dataclass

FEWEST_COLUMNS = 4
FEWEST_CELLS = 2  # in a later row, where a scan can have lost some
MOST_HEADING_LINES = 7

CELL = re.compile(r"\(?\d+\.\d{3,}\)?")
_PHRASE = re.compile(r"\S+(?: \S+)*")


@dataclass(frozen=True)
class _Table:
    centres: list[float]
    headings: tuple[str, ...]


def column_headings(lines: Sequence[str]) -> list[tuple[str, ...]]:
    """For each line of a page, the heading over each of its numbers. Empty for lines that aren't table rows.

    Read off the positions on the page, because a small model asked to count columns takes the wrong one.
    """
    headings: list[tuple[str, ...]] = []
    table: _Table | None = None
    for number, line in enumerate(lines):
        centres = [_centre(cell) for cell in CELL.finditer(line)]
        if len(centres) < (FEWEST_CELLS if table else FEWEST_COLUMNS):
            table = None
            headings.append(())
            continue
        table = table or _Table(centres, _headings(lines[:number], centres))
        headings.append(tuple(table.headings[_nearest(centre, table.centres)] for centre in centres))
    return headings


def heading_over(value: float, line: str, headings: tuple[str, ...]) -> str | None:
    """The heading over this number in a row, or nothing if the row has the number twice or not at all."""
    cells = [float(cell.group().strip("()")) for cell in CELL.finditer(line)]
    if cells.count(value) != 1 or len(cells) != len(headings):
        return None
    return headings[cells.index(value)]


def number_cells(line: str) -> str:
    """Writes the column's number in front of each cell of a row."""
    columns = itertools.count(1)
    return CELL.sub(lambda cell: f"[{next(columns)}] {cell.group()}", line)


def _headings(above: Sequence[str], centres: list[float]) -> tuple[str, ...]:
    rows: list[list[str]] = []
    for line in reversed(above[-MOST_HEADING_LINES:]):
        if len(line) < centres[len(centres) // 2]:
            break  # a title, which stops before it reaches the columns on the right
        rows.insert(0, _spread(line, centres))
    return tuple(" ".join(filter(None, column)) for column in zip(*rows, strict=True)) or ("",) * len(centres)


def _spread(line: str, centres: list[float]) -> list[str]:
    """Each column's words in one heading line. A heading over several columns belongs to all of them."""
    phrases = [(_centre(phrase), phrase.group()) for phrase in _PHRASE.finditer(line)]
    own = [
        " ".join(text for centre, text in phrases if _nearest(centre, centres) == column)
        for column in range(len(centres))
    ]
    if len(phrases) == 1:
        return own
    starts = [centre for centre, _ in phrases]
    return [text or phrases[_nearest(centre, starts)][1] for centre, text in zip(centres, own, strict=True)]


def _nearest(position: float, centres: list[float]) -> int:
    return min(range(len(centres)), key=lambda column: abs(centres[column] - position))


def _centre(match: re.Match[str]) -> float:
    return (match.start() + match.end()) / 2
