import re
from collections.abc import Sequence
from dataclasses import dataclass

from ratereader.answers import COMMA_FOR_POINT, numbers

FEWEST_COLUMNS = 4
FEWEST_CELLS = 2  # in a later row, where a scan can have lost some
MOST_HEADING_LINES = 7

CELL = re.compile(rf"\(?(?:\d+\.\d{{3,}}|{COMMA_FOR_POINT})\)?")
_PHRASE = re.compile(r"\S+(?: \S+)*")


@dataclass(frozen=True)
class Column:
    number: int
    heading: str


@dataclass(frozen=True)
class _Table:
    centres: list[float]
    columns: list[Column]


def table_columns(lines: Sequence[str]) -> list[tuple[Column, ...]]:
    """For each line of a page, the column of each of its cells. Empty for lines that aren't table rows.

    Read off the positions on the page, because a small model asked to count columns takes the wrong one.
    """
    columns: list[tuple[Column, ...]] = []
    table: _Table | None = None
    for number, line in enumerate(lines):
        centres = [_centre(cell) for cell in CELL.finditer(line)]
        if len(centres) < (FEWEST_CELLS if table else FEWEST_COLUMNS):
            table = None
            columns.append(())
            continue
        table = table or _Table(centres, _columns(lines[:number], centres))
        columns.append(tuple(table.columns[_nearest(centre, table.centres)] for centre in centres))
    return columns


def heading_over(value: float, row: str, columns: tuple[Column, ...]) -> str | None:
    """The heading over this number in a row, or nothing if the row has the number twice or not at all."""
    cells = [numbers(cell.group()) for cell in CELL.finditer(row)]
    if cells.count([value]) != 1 or len(cells) != len(columns):
        return None
    return columns[cells.index([value])].heading


def number_cells(row: str, columns: tuple[Column, ...]) -> str:
    """Writes the column's number in front of each cell of a row."""
    remaining = iter(columns)
    return CELL.sub(lambda cell: f"[{next(remaining).number}] {cell.group()}", row)


def _columns(above: Sequence[str], centres: list[float]) -> list[Column]:
    return [Column(number, heading) for number, heading in enumerate(_headings(above, centres), 1)]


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
