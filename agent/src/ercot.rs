//! Reads the price of one zone from ERCOT's public page. A page that changed shape is refused, because
//! no price is better than a wrong one.

use anyhow::{Context, Result, ensure};
use clap::ValueEnum;
use jiff::{Timestamp, civil::DateTime, tz::TimeZone};

use crate::price::Reading;

/// Built in, because a small server may have no time zone files. If Texas ever changes its clocks, prices
/// look an hour off and are refused until the agent is updated.
static TEXAS: TimeZone = jiff::tz::get!("America/Chicago");

#[derive(Debug, Clone, Copy, PartialEq, Eq, ValueEnum)]
pub enum Zone {
    West,
    North,
    South,
    Houston,
}

impl Zone {
    const fn row(self) -> &'static str {
        match self {
            Self::West => "LZ_WEST",
            Self::North => "LZ_NORTH",
            Self::South => "LZ_SOUTH",
            Self::Houston => "LZ_HOUSTON",
        }
    }
}

pub fn read_page(page: &str, zone: Zone) -> Result<Reading> {
    let [_, _, _, billed, _] = cells(page, "Settlement Point").context("no price table")?;
    ensure!(words(billed).eq(["RTRDPA", "+", "LMP"]), "the price columns changed");
    let [_, _, _, price, _] = cells(page, zone.row()).context("no row for this zone")?;
    Ok(Reading { at: time(page)?, price: price.parse()? })
}

/// The five cells of the row that starts with `first`.
fn cells<'a>(page: &'a str, first: &str) -> Option<[&'a str; 5]> {
    page.split("</tr>").find_map(|row| {
        let mut texts = row.split("<td").skip(1).map(|cell| {
            let (_, text) = cell.split_once('>')?;
            Some(text.split_once("</td>")?.0.trim())
        });
        let mut row = [""; 5];
        for cell in &mut row {
            *cell = texts.next()??;
        }
        (row.first() == Some(&first) && texts.next().is_none()).then_some(row)
    })
}

fn words(html: &str) -> impl Iterator<Item = &str> {
    html.split("&nbsp;").flat_map(str::split_whitespace)
}

/// The page shows Texas time without saying which one. In the hour that comes twice when the clocks go
/// back, the time could be either, so there is no price.
fn time(page: &str) -> Result<Timestamp> {
    let (_, rest) = page.split_once("Last Updated:").context("no time on the page")?;
    let (text, _) = rest.split_once('<').context("no time on the page")?;
    let text = text.trim_start_matches("&nbsp;").trim();
    let local = DateTime::strptime("%b %d, %Y %H:%M:%S", text)
        .with_context(|| format!("{text:?} is not a time"))?;
    TEXAS.to_ambiguous_timestamp(local).unambiguous().with_context(|| format!("{text} came twice"))
}

#[cfg(test)]
mod tests {
    use super::*;

    const PAGE: &str = include_str!("../../prices/tests/prices.html");
    const PAGE_TIME: &str = "Dec 25, 2026 21:50:16";

    fn at(time: &str) -> Result<Timestamp> {
        read_page(&PAGE.replace(PAGE_TIME, time), Zone::West).map(|reading| reading.at)
    }

    #[test]
    fn a_real_page_gives_each_zone_its_price() {
        let at = "2026-12-26T03:50:16Z".parse().unwrap();
        for (zone, price) in [
            (Zone::West, "9.45"),
            (Zone::North, "11.93"),
            (Zone::South, "11.30"),
            (Zone::Houston, "11.93"),
        ] {
            let price = price.parse().unwrap();
            assert_eq!(read_page(PAGE, zone).unwrap(), Reading { at, price });
        }
    }

    #[test]
    fn the_price_includes_ercots_adder() {
        let page = PAGE.replace(r#"<td class="tdLeft">9.45</td>"#, "<td>5009.45</td>");
        assert_eq!(read_page(&page, Zone::West).unwrap().price.cents(), 500_945);
    }

    #[test]
    fn texas_time_is_read_in_winter_and_summer() {
        assert_eq!(at("Jan 5, 2027 00:00:17").unwrap().to_string(), "2027-01-05T06:00:17Z");
        assert_eq!(at("Jul 05, 2027 23:55:17").unwrap().to_string(), "2027-07-06T04:55:17Z");
    }

    #[test]
    fn an_hour_that_comes_twice_or_never_has_no_price() {
        at("Nov 1, 2026 00:59:59").unwrap();
        at("Nov 1, 2026 01:30:00").unwrap_err();
        at("Nov 1, 2026 02:00:00").unwrap();
        at("Mar 14, 2027 02:30:00").unwrap_err();
    }

    #[test]
    fn a_page_that_changed_shape_is_refused() {
        for (old, new) in [
            ("  RTRDPA&nbsp;+&nbsp;LMP", "LMP"),
            ("<td class='headerValueClass'>LMP</td>", ""),
            ("Settlement Point", "Point"),
            ("LZ_WEST", "WEST"),
            (r#"<td class="tdLeft">9.45</td>"#, ""),
            (r#"<td class="tdLeft">9.45</td>"#, "<td></td>"),
            (r#"<td class="tdLeft">9.45</td>"#, "<td>N/A</td>"),
            ("Last Updated:", "Updated:"),
            (PAGE_TIME, "25.12.2026 21:50"),
        ] {
            let page = PAGE.replacen(old, new, 1);
            assert!(page != PAGE, "{old} isn't on the page");
            assert!(read_page(&page, Zone::West).is_err(), "{old} became {new}");
        }
        for length in 0..PAGE.len() {
            let Some(cut) = PAGE.get(..length) else { continue };
            if let Ok(reading) = read_page(cut, Zone::West) {
                assert_eq!(reading, read_page(PAGE, Zone::West).unwrap());
            }
        }
    }
}
