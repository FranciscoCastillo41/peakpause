import re
from dataclasses import dataclass
from datetime import date
from typing import Any, Literal

Kind = Literal["number", "months", "date", "yes_no"]
Value = float | bool | str | list[str]

MONTHS = (
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
)
# Scans turn some points into commas, such as 2,124988. Four digits would be a year, as in "Oct. 4,2026".
COMMA_FOR_POINT = r"\b\d+,\d{5,}"
_NUMBER = re.compile(r"\d+(?:,\d{3})*(?:\.\d+)?")
VALUE_SCHEMAS: dict[Kind, dict[str, Any]] = {
    "number": {"type": "number"},
    "months": {"type": "array", "items": {"enum": list(MONTHS)}, "minItems": 1, "maxItems": 12},
    "date": {"type": "string", "pattern": r"^[0-9]{4}-[0-9]{2}-[0-9]{2}$"},
    "yes_no": {"type": "boolean"},
}


@dataclass(frozen=True)
class Answer:
    value: Value
    page: int
    quote: str
    heading: str | None = None  # over the number, when it comes from a table


def holds(quote: str, kind: Kind, value: Value) -> bool:
    """Whether the quoted words contain the value. A yes or no can't be checked this way."""
    match kind:
        case "number":
            return value in numbers(quote)
        case "months":
            return isinstance(value, list) and set(value) == _months(quote)
        case "date":
            return value in dates(quote)
        case "yes_no":
            return True


def squash(text: str) -> str:
    # Scans add and drop spaces, such as "forthe" and "80  %".
    return re.sub(r"\s+", "", text)


def numbers(text: str) -> list[float]:
    return [float(number.replace(",", "")) for number in _NUMBER.findall(_restore_points(text))]


def other_unit(question: str, quote: str, value: float) -> str | None:
    """Whether the quote gives dollars where the question asks for a percentage, or the other way around."""
    text = _restore_points(quote)
    found = [number for number in _NUMBER.finditer(text) if float(number.group().replace(",", "")) == value]
    in_dollars = any(text[: number.start()].rstrip().endswith("$") for number in found)
    in_percent = any(text[number.end() :].lstrip().startswith("%") for number in found)
    if "percent" in question and in_dollars:
        return "in dollars, not a percentage"
    if "dollars" in question and in_percent:
        return "a percentage, not in dollars"
    return None


def _restore_points(text: str) -> str:
    return re.sub(COMMA_FOR_POINT, lambda number: number.group().replace(",", "."), text)


def _months(text: str) -> set[str]:
    return {month for month in MONTHS if month in squash(text)}


def dates(text: str) -> set[str]:
    written = re.findall(r"([A-Z][a-z]{2})[a-z]*\.?(\d{1,2}),(\d{4})", squash(text))
    numbered = re.findall(r"(\d{2})/(\d{2})/(\d{2})\b", text)
    parts = [
        (int(year), _month_number(name), int(day)) for name, day, year in written if _month_number(name)
    ] + [(2000 + int(year), int(month), int(day)) for month, day, year in numbered]
    return {found for year, month, day in parts if (found := _iso(year, month, day))}


def _month_number(start: str) -> int:
    return next((number for number, month in enumerate(MONTHS, 1) if month.startswith(start)), 0)


def _iso(year: int, month: int, day: int) -> str | None:
    try:
        return date(year, month, day).isoformat()
    except ValueError:
        return None
