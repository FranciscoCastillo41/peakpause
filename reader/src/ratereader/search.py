import itertools
import math
import re
from collections import Counter
from dataclasses import dataclass

from ratereader.documents import Line

# Chosen on the open questions, where they show the answer's line for 29 of the 30 that have one.
PASSAGES_SHOWN = 20
PASSAGE_LINES = 8
HEADING_LINES = 9
# The usual BM25 settings.
REPEAT_WEIGHT = 1.5
LENGTH_WEIGHT = 0.75


@dataclass(frozen=True)
class _Passage:
    page: int  # counted from 0 here, unlike in a line
    start: int
    terms: Counter[str]


def best_lines(question: str, pages: list[list[Line]]) -> list[Line]:
    """The closest passages, each with the top of its page, where titles and column headings are."""
    shown = {
        (passage.page, line)
        for passage in _closest_passages(question, pages)[:PASSAGES_SHOWN]
        for line in _shown(passage, len(pages[passage.page]))
    }
    return [pages[page][line] for page, line in sorted(shown)]


def _shown(passage: _Passage, total: int) -> set[int]:
    top = range(min(HEADING_LINES, total))
    body = range(passage.start, min(passage.start + PASSAGE_LINES, total))
    return {*top, *body, total - 1}


def _closest_passages(question: str, pages: list[list[Line]]) -> list[_Passage]:
    passages = [passage for number, lines in enumerate(pages) for passage in _passages(number, lines)]
    average = sum(_length(passage.terms) for passage in passages) / len(passages)
    rarity = {
        term: _rarity(sum(term in passage.terms for passage in passages), len(passages))
        for term in _terms(question)
    }

    def closeness(passage: _Passage) -> float:
        length = REPEAT_WEIGHT * (1 - LENGTH_WEIGHT + LENGTH_WEIGHT * _length(passage.terms) / average)
        return sum(
            weight * passage.terms[term] * (REPEAT_WEIGHT + 1) / (passage.terms[term] + length)
            for term, weight in rarity.items()
        )

    return sorted(passages, key=closeness, reverse=True)


def _passages(page: int, lines: list[Line]) -> list[_Passage]:
    # A passage about a charge rarely repeats which service it is for. The top of the page says so.
    heading = Counter(set(_terms(_text(lines[:HEADING_LINES]))))
    step = PASSAGE_LINES // 2
    return [
        _Passage(page, start, heading + Counter(_terms(_text(lines[start : start + PASSAGE_LINES]))))
        for start in range(0, max(1, len(lines) - step), step)
    ]


def _text(lines: list[Line]) -> str:
    return "\n".join(line.text for line in lines)


def _terms(text: str) -> list[str]:
    # Scans split "4CP" into "4 CP", and tables shorten the months.
    joined = re.sub(r"(\d+) +cp\b", r"\1cp", text.lower())
    joined = re.sub(r"\b(jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)[a-z]*", r"\1", joined)
    words = re.findall(r"[a-z0-9]+", joined)
    return words + [f"{first} {second}" for first, second in itertools.pairwise(words)]


def _length(terms: Counter[str]) -> int:
    # A table of rates is mostly numbers, and would otherwise look like a long passage about nothing.
    return 20 + sum(count for term, count in terms.items() if term.replace(" ", "").isalpha())


def _rarity(containing: int, total: int) -> float:
    return math.log(1 + (total - containing + 0.5) / (containing + 0.5))
