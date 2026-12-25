import re
from collections.abc import Sequence
from dataclasses import dataclass
from functools import cache

from ratereader.answers import COMMA_FOR_POINT, dates, numbers
from ratereader.customers import GROUPS

SURE_COLUMNS = 4  # fewer numbers in a line can be prose, so they need headings right above them
LONGEST_HEADING = 60
FEWEST_CELLS = 2  # in a later row, where a scan can have lost some
MOST_HEADING_LINES = 10
# In column widths.
BARE_COLUMN_COST = 0.4
UNUSED_HEADING_COST = 1.0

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
        if not line.strip():
            columns.append(())
            continue
        centres = [_centre(cell) for cell in CELL.finditer(line)]
        if len(centres) < FEWEST_CELLS or not (table := table or _start_table(lines[:number], centres)):
            table = None
            columns.append(())
            continue
        columns.append(_row_columns(table, centres))
    return columns


def _start_table(above: Sequence[str], centres: list[float]) -> _Table | None:
    table = _Table(centres, _columns(above, centres))
    if len(centres) >= SURE_COLUMNS:
        return table
    nearest = next((line for line in reversed(above) if line.strip()), "")
    has_heading_row = len(_PHRASE.findall(nearest)) in (len(centres), len(centres) + 1)
    is_prose = any(len(column.heading) > LONGEST_HEADING for column in table.columns)
    return table if has_heading_row and not is_prose else None


def _row_columns(table: _Table, centres: list[float]) -> tuple[Column, ...]:
    if len(centres) == len(table.centres):  # a long row label can push the numbers to the right
        return tuple(table.columns)
    return tuple(table.columns[_nearest(centre, table.centres)] for centre in centres)


def heading_over(value: float, row: str, columns: tuple[Column, ...]) -> str | None:
    """The heading over this number in a row, or nothing if the row has the number twice or not at all."""
    cells = [numbers(cell.group()) for cell in CELL.finditer(row)]
    if cells.count([value]) != 1 or len(cells) != len(columns):
        return None
    return columns[cells.index([value])].heading


def mismatch(question: str, row: str, heading: str) -> str | None:
    """How a table's row or column differs from the date, unit, customers or division the question names."""
    pairs = (
        (dates(question), dates(row)),
        (_units(question), _units(heading)),
        (_customers(question, "Service"), _customers(heading)),
        (_divisions(question), _divisions(heading)),
    )
    for asked, given in pairs:
        if asked and given and not asked & given:
            return f"for {' and '.join(sorted(given))}, not {' or '.join(sorted(asked))}"
    return None


def number_cells(row: str, columns: tuple[Column, ...]) -> str:
    """Writes the column's number in front of each cell of a row."""
    remaining = iter(columns)
    return CELL.sub(lambda cell: f"[{next(remaining).number}] {cell.group()}", row)


def _units(text: str) -> set[str]:
    return set(re.findall(r"\b(?:12cp|4cp|ncp|kwh)\b", re.sub(r"(\d) +cp", r"\1cp", text.lower())))


def _customers(text: str, after: str = "") -> set[str]:
    """The customer groups that Texas utilities share. A question needs the word after it, because
    "Transmission" is also in the names of charges.
    """
    return set(re.findall(rf"\b({GROUPS})\b(?= *{after})", text))


def _divisions(text: str) -> set[str]:
    return set(re.findall(r"\b[A-Z][a-z]+ Division\b", text))


def _columns(above: Sequence[str], centres: list[float]) -> list[Column]:
    return [Column(number, heading) for number, heading in enumerate(_headings(above, centres), 1)]


def _headings(above: Sequence[str], centres: list[float]) -> tuple[str, ...]:
    rows = [_spread(line, centres) for line in _heading_lines(above, centres) if line.strip()]
    return tuple(" ".join(filter(None, column)) for column in zip(*rows, strict=True)) or ("",) * len(centres)


def _heading_lines(above: Sequence[str], centres: list[float]) -> Sequence[str]:
    """The lines between a table's title and its first row. A wider gap comes after the title."""
    nearest = above[-MOST_HEADING_LINES:]
    for start in range(len(nearest) - 1, 0, -1):
        if not nearest[start - 1].strip() and not nearest[start].strip():
            return nearest[start:]
    # Without a gap, the title is the first line that stops before it reaches the columns on the right.
    for start in range(len(nearest) - 1, -1, -1):
        if nearest[start].strip() and len(nearest[start]) < centres[len(centres) // 2]:
            return nearest[start + 1 :]
    return nearest


def _spread(line: str, centres: list[float]) -> list[str]:
    """Each column's words in one heading line.

    A heading is centred over the columns it covers. So this picks the columns for each heading that put it
    closest to their middle, at the lowest total cost. The row labels' own heading is over no column.
    """
    phrases = [(_centre(phrase), phrase.group()) for phrase in _PHRASE.finditer(line)]
    column_width = (centres[-1] - centres[0]) / (len(centres) - 1)

    @cache
    def cheapest(phrase: int, column: int) -> tuple[float, tuple[str, ...]]:
        if column == len(centres):
            return (len(phrases) - phrase) * UNUSED_HEADING_COST * column_width, ()
        cost, rest = cheapest(phrase, column + 1)
        options: list[tuple[float, tuple[str, ...]]] = [(cost + BARE_COLUMN_COST * column_width, ("", *rest))]
        if phrase < len(phrases):
            centre, text = phrases[phrase]
            cost, rest = cheapest(phrase + 1, column)
            options.append((cost + UNUSED_HEADING_COST * column_width, rest))
            for end in range(column, len(centres)):
                cost, rest = cheapest(phrase + 1, end + 1)
                off_centre = abs(centre - (centres[column] + centres[end]) / 2)
                options.append((cost + off_centre, (text,) * (end + 1 - column) + rest))
        return min(options)

    return list(cheapest(0, 0)[1])


def _nearest(position: float, centres: list[float]) -> int:
    return min(range(len(centres)), key=lambda column: abs(centres[column] - position))


def _centre(match: re.Match[str]) -> float:
    return (match.start() + match.end()) / 2
