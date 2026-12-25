import re
from collections.abc import Sequence

GROUPS = "Residential|Secondary|Primary|Transmission|Lighting"  # shared by all Texas utilities

_ASKED = re.compile(rf"\b({GROUPS})\s+(?:Service|customers)\b")
_LABEL = re.compile(
    rf"(?:[\d.]+\s+)?({GROUPS})(?:\s+Service)?(?=\s*$|\s*[(<>$]|\s+(?:Greater|Less|IDR)\b|\s+\S*\d)",
    re.IGNORECASE,
)
_RATE = re.compile(r"\$|%|\d\.\d")
_ABOVE = re.compile(r"greater\s*than|>", re.IGNORECASE)
_UP_TO = re.compile(r"less\s*than|<", re.IGNORECASE)


def other_customers(question: str, down_to_quote: Sequence[str]) -> str | None:
    """How the customers a line is for differ from the ones the question names.

    Takes the lines from the start of the section to the quote. A row can name its customers itself, or
    stand under a line that only names them.
    """
    asked = _ASKED.search(question)
    label = _label(down_to_quote)
    if not asked or not label:
        return None
    wanted = _describe(asked[1], question)
    given = _describe(label[1], label.string)
    same_size = not wanted[1] or not given[1] or wanted[1] == given[1]
    if wanted[0] == given[0] and same_size:
        return None
    return f"for {' '.join(given).strip()}, not {' '.join(wanted).strip()}"


def _label(down_to_quote: Sequence[str]) -> re.Match[str] | None:
    *above, quoted = down_to_quote
    if label := _LABEL.match(quoted):
        return label
    headings = (_LABEL.match(line) for line in reversed(above) if not _RATE.search(line[-20:]))
    return next(filter(None, headings), None)


def _describe(group: str, text: str) -> tuple[str, str]:
    size = "(larger size)" if _ABOVE.search(text) else "(smaller size)" if _UP_TO.search(text) else ""
    return f"{group.capitalize()} Service", size
