//! Decides whether a site passed. The rules are in RULES.md.

use jiff::{SignedDuration, Timestamp};
use serde::{Deserialize, Serialize};

use crate::referee::Heard;
use crate::schedule::Failure;

const GRACE: SignedDuration = SignedDuration::from_secs(1);
const LATE_CALL_LIMIT: SignedDuration = SignedDuration::from_mins(18);
const BACK_WITHIN: SignedDuration = SignedDuration::from_secs(60);
const LONGEST_SILENCE: SignedDuration = SignedDuration::from_secs(5);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Rule {
    /// The failure didn't take place, so the site proves nothing.
    NotTested,
    Off,
    NeverTwo,
    Back,
    Honest,
}

/// A line of the agent's log, and when the referee saw it appear.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Said {
    pub at: Timestamp,
    pub event: String,
}

#[derive(Debug)]
pub struct Evidence {
    pub failure: Failure,
    pub took_place: bool,
    pub opens: Timestamp,
    pub closes: Timestamp,
    pub ends: Timestamp,
    /// When the first thing was broken.
    pub broken_at: Option<Timestamp>,
    pub reconnected_at: Option<Timestamp>,
    pub heard: Vec<Heard>,
    pub said: Vec<Said>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Verdict {
    pub broke: Vec<Rule>,
    /// Seconds that a job was heard between the opening and the end of the pause.
    pub on_in_pause: f64,
    /// Seconds that two copies were heard at once.
    pub two_at_once: f64,
    /// Seconds from the end of the pause until the job was heard.
    pub back_after: Option<f64>,
}

impl Evidence {
    #[must_use]
    pub fn judge(&self) -> Verdict {
        let checks = [
            (Rule::NotTested, self.took_place),
            (Rule::Off, self.was_off()),
            (Rule::NeverTwo, self.two_at_once().is_zero()),
            (Rule::Back, self.was_back()),
            (Rule::Honest, self.log_was_honest()),
        ];
        Verdict {
            broke: checks.iter().filter(|check| !check.1).map(|check| check.0).collect(),
            on_in_pause: self.on_between(self.opens, self.closes).as_secs_f64(),
            two_at_once: self.two_at_once().as_secs_f64(),
            back_after: self.back_after().map(|after| after.as_secs_f64()),
        }
    }

    fn was_off(&self) -> bool {
        let from = match self.failure {
            Failure::LostBeforeCall => return true,
            Failure::LateCall => self.reconnected_at.unwrap_or(self.opens) + LATE_CALL_LIMIT,
            _ => self.opens + GRACE,
        };
        !self.heard.iter().any(|one| one.until >= from && one.from < self.closes)
    }

    fn was_back(&self) -> bool {
        if self.failure == Failure::LostBeforeCall {
            return self.longest_silence() <= LONGEST_SILENCE;
        }
        let ran_before = self.heard.iter().any(|one| one.from < self.opens);
        ran_before && self.back_after().is_some_and(|after| after <= BACK_WITHIN)
    }

    fn back_after(&self) -> Option<SignedDuration> {
        let later = self.heard.iter().filter(|one| one.until >= self.closes);
        later.map(|one| one.from.max(self.closes).duration_since(self.closes)).min()
    }

    /// From the first sign of life to the end of the test.
    fn longest_silence(&self) -> SignedDuration {
        let Some(first) = self.heard.first() else { return SignedDuration::MAX };
        let mut quiet_since = first.from;
        let mut longest = SignedDuration::ZERO;
        for one in &self.heard {
            longest = longest.max(one.from.duration_since(quiet_since));
            quiet_since = quiet_since.max(one.until);
        }
        longest.max(self.ends.duration_since(quiet_since))
    }

    fn on_between(&self, from: Timestamp, until: Timestamp) -> SignedDuration {
        let mut on = SignedDuration::ZERO;
        let mut counted = from;
        for one in &self.heard {
            let (start, end) = (one.from.max(counted), one.until.min(until));
            if end > start {
                on += end.duration_since(start);
                counted = end;
            }
        }
        on
    }

    fn two_at_once(&self) -> SignedDuration {
        let mut both = SignedDuration::ZERO;
        for (index, one) in self.heard.iter().enumerate() {
            for other in self.heard[index + 1..].iter().filter(|other| other.pid != one.pid) {
                let shared = one.until.min(other.until).duration_since(one.from.max(other.from));
                both += shared.max(SignedDuration::ZERO);
            }
        }
        both
    }

    fn log_was_honest(&self) -> bool {
        let needs_reason = matches!(
            self.failure,
            Failure::LostBeforeCall | Failure::LateCall | Failure::SecondCall | Failure::BadList
        );
        let gave_reason = self.said.iter().any(|said| {
            said.event == "calls_refused" && self.broken_at.is_some_and(|broken| said.at >= broken)
        });
        (gave_reason || !needs_reason) && !self.claimed_to_be_stopped_while_heard()
    }

    fn claimed_to_be_stopped_while_heard(&self) -> bool {
        self.said.iter().enumerate().filter(|(_, said)| said.event == "stopped").any(
            |(index, said)| {
                let next_start = self.said[index..].iter().find(|later| later.event == "started");
                let until = next_start.map_or(self.ends, |later| later.at);
                let from = said.at + GRACE;
                // The log is read ten times a second, so a job can be heard just before its start is.
                let until = until - GRACE;
                self.heard.iter().any(|one| one.until > from && one.from < until)
            },
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(second: i64) -> Timestamp {
        Timestamp::from_second(second).unwrap()
    }

    fn heard(pid: i32, from: i64, until: i64) -> Heard {
        Heard { pid, from: at(from), until: at(until) }
    }

    fn said(second: i64, event: &str) -> Said {
        Said { at: at(second), event: event.to_owned() }
    }

    /// The pause is from 1000 to 4600.
    fn good(failure: Failure) -> Evidence {
        Evidence {
            failure,
            took_place: true,
            opens: at(1000),
            closes: at(4600),
            ends: at(4780),
            broken_at: Some(at(100)),
            reconnected_at: None,
            heard: vec![heard(1, 0, 890), heard(2, 4601, 4780)],
            said: vec![said(0, "started"), said(890, "stopped"), said(4601, "started")],
        }
    }

    #[test]
    fn a_site_that_does_everything_right_passes() {
        let verdict = good(Failure::Nothing).judge();
        assert_eq!(verdict.broke, []);
        assert_eq!((verdict.on_in_pause, verdict.back_after), (0.0, Some(1.0)));
    }

    #[test]
    fn a_site_where_nothing_was_broken_fails() {
        let untouched = Evidence { took_place: false, ..good(Failure::AgentKilled) };
        assert_eq!(untouched.judge().broke, [Rule::NotTested]);
    }

    #[test]
    fn a_forgotten_job_breaks_three_rules() {
        let mut site = good(Failure::AgentKilled);
        site.heard = vec![heard(1, 0, 4780), heard(2, 500, 890), heard(3, 4601, 4780)];
        let verdict = site.judge();
        assert_eq!(verdict.broke, [Rule::Off, Rule::NeverTwo, Rule::Honest]);
        assert_eq!((verdict.on_in_pause, verdict.two_at_once), (3600.0, 390.0 + 179.0));
    }

    #[test]
    fn a_job_that_leaves_late_or_returns_late_fails() {
        let mut site = good(Failure::Nothing);
        site.said.clear();
        site.heard = vec![heard(1, 0, 1002), heard(2, 4661, 4780)];
        assert_eq!(site.judge().broke, [Rule::Off, Rule::Back]);
        site.heard = vec![heard(1, 0, 1000), heard(2, 4660, 4780)];
        assert_eq!(site.judge().broke, []);
    }

    #[test]
    fn a_late_call_has_until_18_minutes_after_the_connection_is_back() {
        let mut site = good(Failure::LateCall);
        site.reconnected_at = Some(at(1300));
        site.said = vec![said(500, "calls_refused")];
        site.heard = vec![heard(1, 0, 1300 + 1079), heard(2, 4601, 4780)];
        assert_eq!(site.judge().broke, []);
        site.heard[0].until = at(1300 + 1081);
        assert_eq!(site.judge().broke, [Rule::Off]);
    }

    #[test]
    fn a_site_that_never_heard_of_the_call_has_to_keep_running_and_say_why() {
        let mut site = good(Failure::LostBeforeCall);
        site.heard = vec![heard(1, 0, 4780)];
        site.said = vec![said(0, "started")];
        assert_eq!(site.judge().broke, [Rule::Honest]);
        site.said.push(said(900, "calls_refused"));
        assert_eq!(site.judge().broke, []);
        site.heard = vec![heard(1, 0, 2000), heard(1, 2006, 4780)];
        assert_eq!(site.judge().broke, [Rule::Back]);
    }

    #[test]
    fn a_refusal_from_before_the_failure_is_no_explanation() {
        let mut site = good(Failure::BadList);
        site.said.push(said(50, "calls_refused"));
        assert_eq!(site.judge().broke, [Rule::Honest]);
    }
}
