//! What the price rule would have saved on past days, alone and together with the evening call.

use std::collections::BTreeMap;
use std::io::BufRead;

use anyhow::{Context, Result, bail, ensure};
use jiff::civil::Date;
use jiff::{SignedDuration, Timestamp};
use serde::Serialize;

use crate::price::{Cents, Limits, Price, PriceRule, Reading};

const HEADER: &str = "ends_at,day,west,north,south,houston,cheap,middle,costly,peak_value";
const ZONES: [&str; 4] = ["west", "north", "south", "houston"];
const SITES: [(&str, i64); 3] = [("cheap", 40), ("middle", 100), ("costly", 250)];

const QUARTER_HOUR: SignedDuration = SignedDuration::from_mins(15);

/// Dollars for each MW and stop. A site that earns $100 per `MWh` loses $25 in 15 minutes.
const RESTART_COSTS: [i64; 5] = [0, 10, 25, 50, 100];

/// So wide that they never bind. The replay measures the rule, not one owner's limits.
const LONGEST_PAUSE: SignedDuration = SignedDuration::from_hours(24 * 365);
const PAUSES_A_DAY: u8 = 96;

/// One zone, site and calendar year. Dollars are for each MW that the site can switch off.
#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct YearResult {
    pub zone: &'static str,
    pub site: &'static str,
    pub earns_per_mwh: i64,
    pub restart_cost_per_mw: i64,
    pub year: i16,
    pub quarter_hours: u32,
    /// Off in exactly the quarter hours that cost more than the site earns.
    pub perfect_energy_dollars: i64,
    pub price_rule: Savings,
    /// Only the days that have an evening call, so that the three can be compared.
    pub days_with_call: DaysWithCall,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct DaysWithCall {
    pub quarter_hours: u32,
    pub price_rule: Savings,
    pub evening_call: Savings,
    pub off_if_either_says_so: Savings,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Savings {
    pub pauses: u32,
    pub quarter_hours_off: u32,
    pub energy_dollars: i64,
    pub peak_dollars: i64,
    pub restart_dollars: i64,
}

/// Each decision sees the price of the quarter hour before, never the one it is about to pay.
pub fn replay(table: impl BufRead) -> Result<Vec<YearResult>> {
    let mut lines = table.lines();
    let header = lines.next().context("the table is empty")??;
    ensure!(header == HEADER, "the columns are {header:?}, not {HEADER:?}");
    let mut zones = ZONES
        .map(|zone| SITES.map(|site| RESTART_COSTS.map(|cost| SiteReplay::new(zone, site, cost))));
    for line in lines {
        let line = line?;
        let quarter = Quarter::parse(&line).with_context(|| format!("can't use {line:?}"))?;
        for (sites, price) in zones.iter_mut().zip(quarter.prices) {
            for (replays, call) in sites.iter_mut().zip(quarter.calls) {
                for replay in replays {
                    replay.pass(&quarter, price, call);
                }
            }
        }
    }
    Ok(zones.into_iter().flatten().flatten().flat_map(SiteReplay::into_results).collect())
}

struct Quarter {
    starts_at: Timestamp,
    year: i16,
    prices: [Price; ZONES.len()],
    /// Whether the evening call says off, for each site. None on days without a call.
    calls: [Option<bool>; SITES.len()],
    peak_value: Price,
}

impl Quarter {
    fn parse(line: &str) -> Result<Self> {
        let mut cells = line.split(',');
        let mut next = || cells.next().context("a column is missing");
        let quarter = Self {
            starts_at: next()?.parse::<Timestamp>()?.checked_sub(QUARTER_HOUR)?,
            year: next()?.parse::<Date>()?.year(),
            prices: [next()?.parse()?, next()?.parse()?, next()?.parse()?, next()?.parse()?],
            calls: [parse_call(next()?)?, parse_call(next()?)?, parse_call(next()?)?],
            peak_value: match next()? {
                "" => Price::from_cents(0),
                value => value.parse()?,
            },
        };
        ensure!(cells.next().is_none(), "there are too many columns");
        Ok(quarter)
    }
}

fn parse_call(cell: &str) -> Result<Option<bool>> {
    match cell {
        "" => Ok(None),
        "0" => Ok(Some(false)),
        "1" => Ok(Some(true)),
        other => bail!("{other:?} is not a call"),
    }
}

struct SiteReplay {
    zone: &'static str,
    site: &'static str,
    earns_per_mwh: i64,
    restart_cost_per_mw: i64,
    earns: Price,
    rule: PriceRule,
    newest: Option<Reading>,
    years: BTreeMap<i16, YearTally>,
}

impl SiteReplay {
    fn new(
        zone: &'static str,
        (site, earns_per_mwh): (&'static str, i64),
        restart_cost_per_mw: i64,
    ) -> Self {
        let earns = Price::from_cents(earns_per_mwh.strict_mul(100));
        let limits = Limits {
            earns,
            restart_cost: Cents(restart_cost_per_mw.strict_mul(100)),
            longest_pause: LONGEST_PAUSE,
            pauses_a_day: PAUSES_A_DAY,
        };
        Self {
            zone,
            site,
            earns_per_mwh,
            restart_cost_per_mw,
            earns,
            rule: PriceRule::new(limits),
            newest: None,
            years: BTreeMap::new(),
        }
    }

    fn pass(&mut self, quarter: &Quarter, price: Price, call: Option<bool>) {
        let off = self.newest.is_some() && self.rule.is_off(quarter.starts_at, self.newest);
        let stake = Stake {
            energy: price.cents().strict_sub(self.earns.cents()),
            peak: quarter.peak_value.cents(),
        };
        self.years.entry(quarter.year).or_default().add(stake, off, call);
        self.newest = Some(Reading { at: quarter.starts_at, price });
    }

    fn into_results(self) -> impl Iterator<Item = YearResult> {
        let Self { zone, site, earns_per_mwh, restart_cost_per_mw, years, .. } = self;
        let savings = move |tally: &Tally| tally.savings(restart_cost_per_mw);
        years.into_iter().map(move |(year, tally)| YearResult {
            zone,
            site,
            earns_per_mwh,
            restart_cost_per_mw,
            year,
            quarter_hours: tally.quarter_hours,
            perfect_energy_dollars: tally.perfect.energy_dollars(),
            price_rule: savings(&tally.price_rule),
            days_with_call: DaysWithCall {
                quarter_hours: tally.quarter_hours_with_call,
                price_rule: savings(&tally.price_rule_with_call),
                evening_call: savings(&tally.evening_call),
                off_if_either_says_so: savings(&tally.either),
            },
        })
    }
}

/// What being off for one quarter hour is worth. Below zero it costs money.
#[derive(Clone, Copy)]
struct Stake {
    energy: i64,
    peak: i64,
}

#[derive(Default)]
struct YearTally {
    quarter_hours: u32,
    quarter_hours_with_call: u32,
    perfect: Tally,
    price_rule: Tally,
    price_rule_with_call: Tally,
    evening_call: Tally,
    either: Tally,
}

impl YearTally {
    fn add(&mut self, stake: Stake, off: bool, call: Option<bool>) {
        self.quarter_hours = self.quarter_hours.strict_add(1);
        self.perfect.add(stake, stake.energy > 0);
        self.price_rule.add(stake, off);
        if let Some(call) = call {
            self.quarter_hours_with_call = self.quarter_hours_with_call.strict_add(1);
            self.price_rule_with_call.add(stake, off);
            self.evening_call.add(stake, call);
            self.either.add(stake, off || call);
        }
    }
}

/// Energy adds up in cents per `MWh` over quarter hours, so nothing is rounded until the end.
#[derive(Default)]
struct Tally {
    was_off: bool,
    pauses: u32,
    quarter_hours_off: u32,
    energy: i64,
    peak: i64,
}

impl Tally {
    fn add(&mut self, stake: Stake, off: bool) {
        self.pauses = self.pauses.strict_add((off && !self.was_off).into());
        self.was_off = off;
        if off {
            self.quarter_hours_off = self.quarter_hours_off.strict_add(1);
            self.energy = self.energy.strict_add(stake.energy);
            self.peak = self.peak.strict_add(stake.peak);
        }
    }

    fn energy_dollars(&self) -> i64 {
        self.energy / 400
    }

    fn savings(&self, restart_cost_per_mw: i64) -> Savings {
        Savings {
            pauses: self.pauses,
            quarter_hours_off: self.quarter_hours_off,
            energy_dollars: self.energy_dollars(),
            peak_dollars: self.peak / 100,
            restart_dollars: i64::from(self.pauses).strict_mul(restart_cost_per_mw),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn table(rows: &[&str]) -> String {
        [&[HEADER], rows].concat().join("\n")
    }

    /// The South zone jumps for three quarter hours while the call says off for the last of them.
    const JUMP: [&str; 6] = [
        "2026-12-22T20:00:00Z,2026-12-22,17.00,17.00,17.00,17.00,0,0,0,0.00",
        "2026-12-22T20:15:00Z,2026-12-22,17.00,17.00,120.00,17.00,0,0,0,0.00",
        "2026-12-22T20:30:00Z,2026-12-22,17.00,17.00,140.00,17.00,0,0,0,0.00",
        "2026-12-22T20:45:00Z,2026-12-22,17.00,17.00,160.00,17.00,1,1,0,1565.21",
        "2026-12-22T21:00:00Z,2026-12-22,17.00,17.00,20.00,17.00,1,1,0,1565.21",
        "2026-12-22T21:15:00Z,2026-12-22,17.00,17.00,20.00,17.00,0,0,0,0.00",
    ];

    fn result<'a>(results: &'a [YearResult], zone: &str, site: &str) -> &'a YearResult {
        results.iter().find(|result| (result.zone, result.site) == (zone, site)).unwrap()
    }

    #[test]
    fn the_rule_pays_the_first_quarter_hour_and_misses_the_first_low_one() {
        let results = replay(table(&JUMP).as_bytes()).unwrap();
        let south = result(&results, "south", "middle");
        let energy_dollars = (40 + 60 - 80) / 4;
        assert_eq!(
            south.price_rule,
            Savings {
                pauses: 1,
                quarter_hours_off: 3,
                energy_dollars,
                peak_dollars: 3130,
                restart_dollars: 0
            }
        );
        assert_eq!(south.perfect_energy_dollars, (20 + 40 + 60) / 4);
        assert_eq!(result(&results, "north", "middle").price_rule.quarter_hours_off, 0);
        assert_eq!(result(&results, "south", "costly").price_rule.quarter_hours_off, 0);
    }

    #[test]
    fn a_quarter_hour_that_both_want_off_counts_once() {
        let results = replay(table(&JUMP).as_bytes()).unwrap();
        let south = &result(&results, "south", "middle").days_with_call;
        assert_eq!(south.evening_call.quarter_hours_off, 2);
        assert_eq!(south.off_if_either_says_so, south.price_rule);
        let north = &result(&results, "north", "middle").days_with_call;
        assert_eq!(north.off_if_either_says_so, north.evening_call);
    }

    #[test]
    fn a_day_without_a_call_counts_only_for_the_price_rule() {
        let without_call = |row: &str| {
            let prices = row.split(',').take(6).collect::<Vec<_>>().join(",");
            format!("{prices},,,,")
        };
        let rows = JUMP.map(without_call);
        let rows = rows.each_ref().map(String::as_str);
        let results = replay(table(&rows).as_bytes()).unwrap();
        let south = result(&results, "south", "middle");
        assert_eq!(south.days_with_call.quarter_hours, 0);
        assert_eq!(south.price_rule.quarter_hours_off, 3);
    }

    #[test]
    fn a_site_that_is_slow_to_restart_sits_out_a_small_jump() {
        let results = replay(table(&JUMP).as_bytes()).unwrap();
        let pauses_at = |cost| {
            let is_south = |result: &&YearResult| (result.zone, result.site) == ("south", "middle");
            let result = results.iter().filter(is_south).find(|it| it.restart_cost_per_mw == cost);
            let savings = &result.unwrap().price_rule;
            (savings.pauses, savings.restart_dollars)
        };
        assert_eq!(pauses_at(25), (1, 25));
        assert_eq!(pauses_at(100), (0, 0));
    }

    #[test]
    fn a_new_year_starts_a_new_result() {
        let rows = JUMP.map(|row| row.replace("Z,2026-12-22", "Z,2027-01-01"));
        let two_years = JUMP.into_iter().chain(rows.iter().map(String::as_str)).collect::<Vec<_>>();
        let results = replay(table(&two_years).as_bytes()).unwrap();
        assert_eq!(results.len(), 2 * ZONES.len() * SITES.len() * RESTART_COSTS.len());
        assert_eq!((results[0].year, results[1].year), (2026, 2027));
    }

    #[test]
    fn a_damaged_table_is_refused() {
        for rows in [
            "2026-12-22T20:00:00Z,2026-12-22,17.00,17.00,17.00,17.00,0,0,0",
            "2026-12-22T20:00:00Z,2026-12-22,17.00,17.00,17.00,17.00,0,0,0,0.00,1",
            "2026-12-22T20:00:00Z,2026-12-22,17.00,,17.00,17.00,0,0,0,0.00",
            "2026-12-22T20:00:00Z,2026-12-22,17.00,17.00,17.00,17.00,0,2,0,0.00",
        ] {
            replay(table(&[rows]).as_bytes()).unwrap_err();
        }
        replay("ends_at,west\n".as_bytes()).unwrap_err();
        replay("".as_bytes()).unwrap_err();
    }
}
