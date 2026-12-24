from ratereader.tables import column_headings, heading_over, number_cells

PAGE = """\
Transmission Charge
                 Residential           Secondary Service              Primary
                   Service       10 kW or less    Over 10 kW          Service
Effective Date     ($/kWh)          ($/kWh)        ($/4CP kW)       ($/4CP kW)
Oct. 4, 2026       0.021669         0.013382        6.536625         6.260839
March 1, 2026      0.019046                         6.050798         3.491759
Sept. 1, 2025      0.023580         0.018157        5.480386         3.395215
The charge is updated twice a year.""".splitlines()

HEADINGS = (
    "Residential Service Effective Date ($/kWh)",
    "Secondary Service 10 kW or less ($/kWh)",
    "Secondary Service Over 10 kW ($/4CP kW)",
    "Primary Service ($/4CP kW)",
)


def test_each_number_gets_the_words_above_it() -> None:
    assert column_headings(PAGE)[4] == HEADINGS


def test_a_row_that_lost_a_number_keeps_the_others_in_their_columns() -> None:
    residential, _, secondary, primary = HEADINGS
    assert column_headings(PAGE)[5] == (residential, secondary, primary)


def test_older_rates_are_not_taken_for_headings() -> None:
    assert column_headings(PAGE)[6] == HEADINGS


def test_lines_outside_the_table_have_no_headings() -> None:
    headings = column_headings(PAGE)
    assert not any(headings[:4])
    assert not headings[-1]


def test_a_table_at_the_top_of_a_page_has_empty_headings() -> None:
    assert column_headings(PAGE[4:5]) == [("",) * 4]


def test_two_rates_a_digit_apart_keep_their_own_headings() -> None:
    row = "0.021669  0.013382  6.536625  6.260839"
    assert heading_over(6.260839, row, HEADINGS) == "Primary Service ($/4CP kW)"
    assert heading_over(6.536625, row, HEADINGS) == "Secondary Service Over 10 kW ($/4CP kW)"


def test_no_heading_when_the_column_is_unclear() -> None:
    assert heading_over(1.111, "1.111  1.111  2.222", ("a", "b", "c")) is None
    assert heading_over(3.333, "1.111  2.222", ("a", "b")) is None


def test_cells_are_numbered_from_one() -> None:
    assert number_cells("Oct. 4, 2026  0.021669  6.260839") == "Oct. 4, 2026  [1] 0.021669  [2] 6.260839"
