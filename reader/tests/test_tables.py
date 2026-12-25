import pytest

from ratereader.tables import Column, heading_over, mismatch, number_cells, table_columns

PAGE = """\
Transmission Charge
                 Residential           Secondary Service              Primary
                   Service       10 kW or less    Over 10 kW          Service
Effective Date     ($/kWh)          ($/kWh)        ($/4CP kW)       ($/4CP kW)
Oct. 4, 2026       0.021669         0.013382        6.536625         6.260839
March 1, 2026      0.019046                         6.050798         3.491759
Sept. 1, 2025      0.023580         0.018157        5.480386         3.395215
The charge is updated twice a year.""".splitlines()

COLUMNS = (
    Column(1, "Residential Service ($/kWh)"),
    Column(2, "Secondary Service 10 kW or less ($/kWh)"),
    Column(3, "Secondary Service Over 10 kW ($/4CP kW)"),
    Column(4, "Primary Service ($/4CP kW)"),
)


def test_each_number_gets_the_words_above_it() -> None:
    assert table_columns(PAGE)[4] == COLUMNS


def test_a_row_that_lost_a_number_keeps_the_others_in_their_columns() -> None:
    residential, _, secondary, primary = COLUMNS
    assert table_columns(PAGE)[5] == (residential, secondary, primary)


def test_older_rates_are_not_taken_for_headings() -> None:
    assert table_columns(PAGE)[6] == COLUMNS


def test_lines_outside_the_table_have_no_headings() -> None:
    columns = table_columns(PAGE)
    assert not any(columns[:4])
    assert not columns[-1]


def test_a_table_at_the_top_of_a_page_has_empty_headings() -> None:
    assert {column.heading for column in table_columns(PAGE[4:5])[0]} == {""}


def test_two_rates_in_a_row_keep_their_own_headings() -> None:
    row = "0.021669  0.013382  6.536625  6.260839"
    assert heading_over(6.260839, row, COLUMNS) == "Primary Service ($/4CP kW)"
    assert heading_over(6.536625, row, COLUMNS) == "Secondary Service Over 10 kW ($/4CP kW)"


def test_no_heading_when_the_column_is_unclear() -> None:
    assert heading_over(1.111, "1.111  1.111  2.222  3.333", COLUMNS) is None
    assert heading_over(4.444, "1.111  1.112  2.222  3.333", COLUMNS) is None


def test_a_lost_number_does_not_shift_the_columns_after_it() -> None:
    row, columns = PAGE[5], table_columns(PAGE)[5]
    assert number_cells(row, columns).split()[3:] == ["[1]", "0.019046", "[3]", "6.050798", "[4]", "3.491759"]


def test_a_point_scanned_as_a_comma_is_still_a_cell() -> None:
    row = "0.021669  0.013382  6,536625  6.260839"
    assert heading_over(6.536625, row, COLUMNS) == "Secondary Service Over 10 kW ($/4CP kW)"


def test_a_group_heading_covers_only_the_columns_it_is_centred_over() -> None:
    page = """\
                Small                   Large                   Huge
Effective      ($/kWh)     Line       Substation    Other     ($/4CP kW)
May 1, 2026    0.021669    6.207957    5.801711    4.606104    6.260839""".splitlines()
    assert [column.heading for column in table_columns(page)[2]] == [
        "Small ($/kWh)",
        "Large Line",
        "Large Substation",
        "Large Other",
        "Huge ($/4CP kW)",
    ]


def test_a_year_right_after_the_day_is_not_a_cell() -> None:
    assert len(table_columns(["Oct. 4,2026  0.021669  0.013382  6.536625  6.260839"])[0]) == 4


ASKED = "What is the Transmission Charge for Primary Service from October 4, 2026, in dollars per 4CP kW?"


@pytest.mark.parametrize(
    ("row", "heading"),
    [
        ("August 1, 2026  6.050798", "Primary ($/4CP kW)"),
        ("Oct. 4, 2026  4.606104", "Primary ($/NCP kW)"),
        ("Oct. 4, 2026  6.260839", "Transmission Service ($/4CP kW)"),
    ],
)
def test_notices_another_date_unit_or_customer(row: str, heading: str) -> None:
    assert mismatch(ASKED, row, heading)


@pytest.mark.parametrize(
    ("row", "heading"),
    [
        ("Oct. 4,2026  6.536625", "Primary ($/4 CP kW)"),
        ("Oct. 4, 2026  6.207957", "Primary ($MCP JW)"),
        ("Transmission Service  6.260839", "($/4CP kW)"),
    ],
    ids=["the same", "a unit the scan garbled", "a row without a date"],
)
def test_lets_the_rest_through(row: str, heading: str) -> None:
    assert not mismatch(ASKED, row, heading)


def test_a_short_line_inside_the_headings_does_not_hide_the_customers() -> None:
    page = """\
Past rates


                 Residential     Secondary Service         Primary Service
                   Service     Small         Large        Small         Large
Start     No.
          ($/kWh)  ($/kWh)    ($/kW)       ($/4CP kW)    ($/kW)      ($/4CP kW)

May 2026           0.024281   4.500903     6.433548     0.392672     4.115376""".splitlines()
    headings = [column.heading for column in table_columns(page)[-1]]
    assert [heading.split()[0] for heading in headings] == [
        "Residential",
        "Secondary",
        "Secondary",
        "Primary",
        "Primary",
    ]


def test_an_empty_line_between_rows_does_not_end_the_table() -> None:
    assert table_columns([*PAGE[:5], "", PAGE[6]])[6] == COLUMNS


TWO_COLUMNS = """\
                                     Central Division     North Division
Rate Schedule                             Factor              Factor
Residential Service                     $0.000849           $0.000876
Secondary Service Less Than or Equal to 10 kW       $0.000275           $0.001074""".splitlines()


def test_a_long_row_label_does_not_move_numbers_to_the_next_column() -> None:
    for row in table_columns(TWO_COLUMNS)[-2:]:
        assert [column.heading for column in row] == ["Central Division Factor", "North Division Factor"]


def test_two_numbers_below_a_sentence_are_not_a_table() -> None:
    sentence = "The credit applies to each customer and is as follows for the period:"
    assert table_columns([sentence, TWO_COLUMNS[2]]) == [(), ()]


def test_notices_another_division() -> None:
    question = "What is the factor for Primary customers in the North Division?"
    assert mismatch(question, "Primary  $0.000903  $0.000092", "Central Division Factor")
    assert not mismatch(question, "Primary  $0.000903  $0.000092", "North Division Factor")
