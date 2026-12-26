//! Decides when power costs more than a site earns from it. It has no clock, network or disk.

use std::collections::VecDeque;
use std::fmt;
use std::str::FromStr;

use anyhow::{Context, Result, ensure};
use jiff::{SignedDuration, Timestamp};
use serde::{Deserialize, Serialize};

/// Two of ERCOT's five-minute runs may go missing before a price counts as unknown.
const FRESH_FOR: SignedDuration = SignedDuration::from_mins(15);
const SECONDS_IN_AN_HOUR: i64 = 3600;
const DAY: SignedDuration = SignedDuration::from_hours(24);

/// Dollars per `MWh` in whole cents, so that adding up seven years is exact.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Deserialize)]
#[serde(try_from = "&str")]
pub struct Price(i64);

impl Price {
    #[must_use]
    pub const fn from_cents(cents: i64) -> Self {
        Self(cents)
    }

    #[must_use]
    pub const fn cents(self) -> i64 {
        self.0
    }
}

impl FromStr for Price {
    type Err = anyhow::Error;

    fn from_str(text: &str) -> Result<Self> {
        let bad = || format!("{text:?} is not a price in dollars and cents");
        let (sign, digits) = text.strip_prefix('-').map_or((1, text), |digits| (-1, digits));
        let (dollars, cents) = digits.split_once('.').unwrap_or((digits, "00"));
        let is_plain = |part: &str| part.bytes().all(|byte| byte.is_ascii_digit());
        ensure!(cents.len() == 2 && is_plain(dollars) && is_plain(cents), bad());
        let dollars: i64 = dollars.parse().with_context(bad)?;
        let cents: i64 = cents.parse().with_context(bad)?;
        let total = dollars.checked_mul(100).and_then(|whole| whole.checked_add(cents));
        total.and_then(|total| total.checked_mul(sign)).map(Self).with_context(bad)
    }
}

impl TryFrom<&str> for Price {
    type Error = anyhow::Error;

    fn try_from(text: &str) -> Result<Self> {
        text.parse()
    }
}

impl fmt::Display for Price {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let sign = if self.0 < 0 { "-" } else { "" };
        let cents = self.0.unsigned_abs();
        write!(f, "{sign}{}.{:02}", cents / 100, cents % 100)
    }
}

/// Written as text, because a JSON number would be read back as a rounded one.
impl Serialize for Price {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(self)
    }
}

/// Whole cents for each MW.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct Cents(pub i64);

/// What the grid charges, and since when.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Reading {
    pub at: Timestamp,
    pub price: Price,
}

impl Reading {
    #[must_use]
    pub fn is_fresh(&self, now: Timestamp) -> bool {
        (SignedDuration::ZERO..=FRESH_FOR).contains(&now.duration_since(self.at))
    }
}

/// What the owner allows. The rule never goes past these, whatever the price does.
#[derive(Debug, Clone, Copy)]
pub struct Limits {
    /// Above this, running loses money.
    pub earns: Price,
    /// What one stop and restart loses, for each MW.
    pub restart_cost: Cents,
    pub longest_pause: SignedDuration,
    pub pauses_a_day: u8,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Phase {
    /// Running has lost this much lately, in cents per `MWh` times seconds.
    Running {
        lost: i64,
    },
    Paused {
        since: Timestamp,
    },
    /// A limit was reached, so the site runs until the price has been low once.
    SittingOut,
}

#[derive(Debug, Clone, Copy)]
struct Look {
    at: Timestamp,
    /// What running loses, in cents per `MWh`. Below zero, it earns.
    loses: i64,
}

#[derive(Debug)]
pub struct PriceRule {
    limits: Limits,
    phase: Phase,
    last_look: Option<Look>,
    recent_pauses: VecDeque<Timestamp>,
}

impl PriceRule {
    #[must_use]
    pub fn new(limits: Limits) -> Self {
        let recent_pauses = VecDeque::with_capacity(limits.pauses_a_day.into());
        Self { limits, phase: Phase::Running { lost: 0 }, last_look: None, recent_pauses }
    }

    /// Goes on where an earlier run stopped, so a restart gives no fresh allowance of pauses.
    pub fn remember(&mut self, at: Timestamp, off: bool, price: Option<Price>) {
        self.phase = if off {
            self.recent_pauses.push_back(at);
            Phase::Paused { since: at }
        } else if price.is_some_and(|price| price > self.limits.earns) {
            Phase::SittingOut
        } else {
            Phase::Running { lost: 0 }
        };
    }

    /// True while the site should be off. Without a fresh price it runs.
    ///
    /// It stops once running has lost as much as a stop would. Nobody knows how long a high price lasts,
    /// and this is the standard answer to renting or buying when you don't know for how long.
    pub fn is_off(&mut self, now: Timestamp, newest: Option<Reading>) -> bool {
        let fresh = newest.filter(|reading| reading.is_fresh(now));
        let loses = fresh.map_or(0, |reading| reading.price.0.saturating_sub(self.limits.earns.0));
        let lately = self.lost_since_last_look(now, fresh, loses);
        self.phase = match self.phase {
            Phase::Running { lost } => self.run_or_stop(now, loses, lost.saturating_add(lately)),
            _ if loses <= 0 => Phase::Running { lost: 0 },
            Phase::Paused { since } if now.duration_since(since) >= self.limits.longest_pause => {
                Phase::SittingOut
            }
            same => same,
        };
        matches!(self.phase, Phase::Paused { .. })
    }

    /// Time until the owner's longest pause ends the one in force.
    #[must_use]
    pub fn pause_left(&self, now: Timestamp) -> Option<SignedDuration> {
        let Phase::Paused { since } = self.phase else { return None };
        Some(self.limits.longest_pause.saturating_sub(now.duration_since(since)))
    }

    /// The price seen last time counts until the new one took over. Time without a fresh price isn't
    /// counted, because nobody knows what it cost.
    fn lost_since_last_look(&mut self, now: Timestamp, fresh: Option<Reading>, loses: i64) -> i64 {
        let Some(last) = self.last_look.replace(Look { at: now, loses }) else { return 0 };
        let took_over = fresh.map_or(now, |reading| reading.at.max(last.at));
        let before = last.loses.saturating_mul(seconds_between(last.at, took_over));
        before.saturating_add(loses.saturating_mul(seconds_between(took_over, now)))
    }

    fn run_or_stop(&mut self, now: Timestamp, loses: i64, lost: i64) -> Phase {
        let lost = lost.max(0);
        let restart_cost = self.limits.restart_cost.0.saturating_mul(SECONDS_IN_AN_HOUR);
        if loses > 0 && lost >= restart_cost {
            self.start_pause(now)
        } else {
            Phase::Running { lost }
        }
    }

    fn start_pause(&mut self, now: Timestamp) -> Phase {
        while self.recent_pauses.front().is_some_and(|&start| now.duration_since(start) >= DAY) {
            self.recent_pauses.pop_front();
        }
        if self.recent_pauses.len() >= self.limits.pauses_a_day.into() {
            return Phase::SittingOut;
        }
        self.recent_pauses.push_back(now);
        Phase::Paused { since: now }
    }
}

fn seconds_between(start: Timestamp, end: Timestamp) -> i64 {
    end.duration_since(start).clamp(SignedDuration::ZERO, FRESH_FOR).as_secs()
}

#[cfg(test)]
mod tests {
    use super::*;

    const LIMITS: Limits = Limits {
        earns: Price::from_cents(10_000),
        restart_cost: Cents(0),
        longest_pause: SignedDuration::from_hours(4),
        pauses_a_day: 3,
    };
    const LOW: i64 = 1_700;
    const HIGH: i64 = 10_600;

    fn minute(minutes: i64) -> Timestamp {
        Timestamp::from_second(minutes.strict_mul(60)).unwrap()
    }

    fn reading(minutes: i64, cents: i64) -> Reading {
        Reading { at: minute(minutes), price: Price::from_cents(cents) }
    }

    #[test]
    fn a_price_is_read_to_the_cent_or_refused() {
        for (text, cents) in
            [("106.40", 10_640), ("-21.02", -2_102), ("-0.05", -5), ("5000", 500_000)]
        {
            assert_eq!(text.parse::<Price>().unwrap().cents(), cents);
            let written = Price::from_cents(cents).to_string();
            assert_eq!(written.parse::<Price>().unwrap().cents(), cents, "{written}");
        }
        for text in
            ["", "-", ".50", "1.5", "1.234", "1,000.00", "+1.00", "NaN", "9223372036854775807.00"]
        {
            assert!(text.parse::<Price>().is_err(), "{text:?}");
        }
    }

    #[test]
    fn a_price_equal_to_what_the_site_earns_is_no_reason_to_stop() {
        let mut rule = PriceRule::new(LIMITS);
        assert!(!rule.is_off(minute(0), Some(reading(0, 10_000))));
        assert!(rule.is_off(minute(5), Some(reading(5, 10_001))));
    }

    #[test]
    fn an_old_or_future_price_never_stops_the_site() {
        let mut rule = PriceRule::new(LIMITS);
        assert!(!rule.is_off(minute(0), None));
        assert!(!rule.is_off(minute(0), Some(reading(1, HIGH))));
        assert!(!rule.is_off(minute(16), Some(reading(0, HIGH))));
    }

    #[test]
    fn a_pause_outlives_two_missing_runs_and_then_ends() {
        let mut rule = PriceRule::new(LIMITS);
        assert!(rule.is_off(minute(0), Some(reading(0, HIGH))));
        assert!(rule.is_off(minute(15), Some(reading(0, HIGH))));
        assert!(!rule.is_off(minute(16), Some(reading(0, HIGH))));
    }

    #[test]
    fn after_the_longest_pause_the_site_runs_until_the_price_has_been_low() {
        let mut rule = PriceRule::new(LIMITS);
        let hours_off = (0..12 * 24)
            .filter(|step| rule.is_off(minute(step * 5), Some(reading(step * 5, HIGH))));
        assert_eq!(hours_off.count(), 4 * 12);
        assert!(!rule.is_off(minute(1440), Some(reading(1440, LOW))));
        assert!(rule.is_off(minute(1445), Some(reading(1445, HIGH))));
    }

    #[test]
    fn no_day_has_more_pauses_than_allowed_wherever_it_starts() {
        let mut rule = PriceRule::new(LIMITS);
        let mut was_off = false;
        let mut starts = Vec::new();
        for step in 0..3 * 288 {
            let price = if step % 7 < 3 { HIGH } else { LOW };
            let off = rule.is_off(minute(step * 5), Some(reading(step * 5, price)));
            if off && !was_off {
                starts.push(minute(step * 5));
            }
            was_off = off;
        }
        assert!(starts.len() > 6);
        for pauses in starts.windows(4) {
            assert!(pauses[3].duration_since(pauses[0]) >= DAY);
        }
    }

    #[test]
    fn a_restarted_agent_continues_the_same_pause() {
        let mut rule = PriceRule::new(LIMITS);
        rule.remember(minute(0), true, Some(Price::from_cents(HIGH)));
        assert!(rule.is_off(minute(239), Some(reading(239, HIGH))));
        assert_eq!(rule.pause_left(minute(239)), Some(SignedDuration::from_mins(1)));
        assert!(!rule.is_off(minute(240), Some(reading(240, HIGH))));
    }

    #[test]
    fn a_restarted_agent_gets_no_new_allowance() {
        let mut sat_out = PriceRule::new(LIMITS);
        sat_out.remember(minute(0), true, Some(Price::from_cents(HIGH)));
        sat_out.remember(minute(240), false, Some(Price::from_cents(HIGH)));
        assert!(!sat_out.is_off(minute(245), Some(reading(245, HIGH))));

        let mut used_up = PriceRule::new(LIMITS);
        for pause in 0..3 {
            used_up.remember(minute(pause * 10), true, Some(Price::from_cents(HIGH)));
            used_up.remember(minute(pause * 10 + 5), false, Some(Price::from_cents(LOW)));
        }
        assert!(!used_up.is_off(minute(60), Some(reading(60, HIGH))));
        assert!(!used_up.is_off(minute(1439), Some(reading(1439, LOW))));
        assert!(used_up.is_off(minute(1440), Some(reading(1440, HIGH))));
    }

    #[test]
    fn a_stop_waits_until_running_has_lost_what_it_costs() {
        let mut rule = PriceRule::new(Limits { restart_cost: Cents(150), ..LIMITS });
        let off =
            |rule: &mut PriceRule, at, cents| rule.is_off(minute(at), Some(reading(at, cents)));
        assert!(!off(&mut rule, 0, 10_600));
        assert!(!off(&mut rule, 5, 10_600));
        assert!(!off(&mut rule, 10, 10_600));
        assert!(off(&mut rule, 15, 10_600));
        assert!(!off(&mut rule, 20, LOW));
        assert!(!off(&mut rule, 25, 10_600));
    }

    #[test]
    fn a_new_price_is_not_charged_to_the_time_before_it() {
        let mut rule = PriceRule::new(Limits { restart_cost: Cents(50), ..LIMITS });
        assert!(!rule.is_off(minute(0), Some(reading(0, LOW))));
        assert!(!rule.is_off(minute(5), Some(reading(5, 10_600))));
        assert!(rule.is_off(minute(10), Some(reading(10, 10_600))));
    }

    #[test]
    fn cheap_power_makes_up_for_a_short_jump() {
        let mut rule = PriceRule::new(Limits { restart_cost: Cents(100), ..LIMITS });
        for step in 0..100 {
            let price = if step % 2 == 0 { HIGH } else { LOW };
            assert!(!rule.is_off(minute(step * 5), Some(reading(step * 5, price))));
        }
    }

    /// South zone, every five-minute run from 1:50 to 2:45 PM on December 22, 2026.
    #[test]
    fn the_december_22_jump_is_a_single_pause_of_35_minutes() {
        const RUNS: [(&str, &str); 12] = [
            ("19:50:19", "16.47"),
            ("19:55:18", "17.16"),
            ("20:00:20", "106.40"),
            ("20:05:18", "106.71"),
            ("20:10:17", "106.84"),
            ("20:15:17", "108.06"),
            ("20:20:17", "110.07"),
            ("20:25:17", "109.22"),
            ("20:30:17", "109.64"),
            ("20:35:17", "17.51"),
            ("20:40:18", "17.42"),
            ("20:45:17", "16.95"),
        ];
        let mut rule = PriceRule::new(LIMITS);
        let off: Vec<_> = RUNS
            .iter()
            .filter(|(time, price)| {
                let at = format!("2026-12-22T{time}Z").parse().unwrap();
                rule.is_off(at, Some(Reading { at, price: price.parse().unwrap() }))
            })
            .map(|(time, _)| *time)
            .collect();
        assert_eq!(off, RUNS[2..9].iter().map(|(time, _)| *time).collect::<Vec<_>>());
    }
}
