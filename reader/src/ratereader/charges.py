import re
from collections.abc import Sequence

from ratereader.answers import squash

FEWEST_INITIALS = 3  # "TCRF" stands for one charge, "MC" could be anything

_NAME = r"(?:[A-Z][a-z]+ )+(?:Charge|Factor|Fee|Credit|Rate)\b"
_ONLY_A_NAME = re.compile(r"(?:[\w.]+\. +)?(?!Factor)(?:[A-Z][a-z]+ +)+(?:Charge|Factor|Fee|Credit):?")


def missing_charge(question: str, down_to_quote: Sequence[str]) -> str | None:
    """The charge the question names, if the quoted line isn't listed under it.

    Rate documents repeat the same customers and units under every charge, so a line can look right and be
    for something else. Takes the lines from the start of the section to the quote.
    """
    asked = re.search(_NAME, question)
    if not asked:
        return None
    name = asked.group()
    for line in reversed(down_to_quote):
        if _mentions(line, name):
            return None
        if _ONLY_A_NAME.fullmatch(line):
            break
    return name


def _mentions(line: str, name: str) -> bool:
    initials = "".join(word[0] for word in name.split())
    is_known_by_initials = len(initials) >= FEWEST_INITIALS and re.search(rf"\b{initials}\b", line)
    return bool(is_known_by_initials) or squash(name).lower() in squash(line).lower()
