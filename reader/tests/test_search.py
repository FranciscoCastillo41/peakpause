from ratereader.documents import Line
from ratereader.search import HEADING_LINES, PASSAGE_LINES, PASSAGES_SHOWN, best_lines, section_start


def page(number: int, *lines: str) -> list[Line]:
    return [Line(number, line) for line in lines]


FILLER = [
    page(n, *[f"Meters are read by the company on day {line}." for line in range(60)]) for n in range(1, 30)
]


def test_finds_the_right_page_among_many() -> None:
    pages = [*FILLER, page(30, "Transmission charge", "Billed on the 4 CP demand in September.")]
    found = best_lines("Which months set the 4CP demand?", pages)
    assert any(line.page == 30 for line in found)


def test_a_passage_brings_the_top_of_its_page() -> None:
    long_page = page(1, "Rates for large sites", *["Nothing here."] * 80, "The ratchet is 80 percent.")
    found = best_lines("What is the ratchet?", [long_page])
    assert found[0].text == "Rates for large sites"
    assert found[-1].text == "The ratchet is 80 percent."


def test_lines_come_once_and_in_order() -> None:
    found = best_lines("When are meters read?", FILLER)
    pages = [line.page for line in found]
    assert pages == sorted(pages)
    assert len(found) <= PASSAGES_SHOWN * (PASSAGE_LINES + HEADING_LINES + 1)


def test_a_table_is_not_passed_over_for_being_full_of_numbers() -> None:
    table = page(30, "Distribution charge", *["Sept. 1  " + "  ".join(["0.018157"] * 9)] * 8)
    found = best_lines("What is the distribution charge from September 1?", [*FILLER, table])
    assert any(line.page == 30 for line in found)


def test_a_continued_page_brings_its_sections_title() -> None:
    pages = [
        page(1, "Page 1 of 2", "Service for small sites"),
        page(2, "Page 2 of 2", *["Nothing here."] * 20, "The ratchet is 80 percent."),
    ]
    assert best_lines("What is the ratchet?", pages)[1].text == "Service for small sites"


def test_a_section_starts_where_its_page_count_does() -> None:
    pages = [page(1, "Page 1 of 3"), page(2, "Page 2 of 3"), page(3, "Page 3 of 4"), page(4, "Meters")]
    assert [section_start(pages, number) for number in range(4)] == [0, 0, 2, 3]
