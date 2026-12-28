//! How wrong this machine's clock is, judged by the `Date` that comes with every fetched call log.
//!
//! Whoever publishes the calls already decides when the job is off, so believing their clock too
//! gives nobody new power.

use std::fs::File;
use std::io::Read;
use std::path::Path;
use std::time::Instant;

use jiff::{SignedDuration, Timestamp, fmt::rfc2822};

const MAX_HEADER_BYTES: u64 = 64 * 1024;
/// `Date` has whole seconds and the answer takes a while to arrive, so less than this means nothing.
const TOLERANCE: SignedDuration = SignedDuration::from_secs(5);
/// Someone set the clock, or the machine slept. Either way the old measurement is worthless.
const JUMP: SignedDuration = SignedDuration::from_secs(2);

/// When a file was asked for and when it had arrived, both on this machine's clock.
#[derive(Debug, Clone, Copy)]
pub struct Fetched {
    pub asked: Timestamp,
    pub arrived: Timestamp,
}

#[derive(Debug, Clone, Copy)]
struct Measured {
    behind: SignedDuration,
    at: Timestamp,
    running_since: Instant,
}

#[derive(Debug, Default)]
pub struct Clock(Option<Measured>);

impl Clock {
    /// Returns the seconds this clock is behind if that is news.
    pub fn compare(&mut self, server: Timestamp, fetched: Fetched) -> Option<f64> {
        let known = self.behind(fetched.arrived);
        let half = fetched.arrived.duration_since(fetched.asked).checked_div(2)?;
        let behind = server.duration_since(fetched.asked.checked_add(half).ok()?);
        let tolerance = TOLERANCE.saturating_add(half);
        let behind = if behind.abs() > tolerance { behind } else { SignedDuration::ZERO };
        self.0 = Some(Measured { behind, at: fetched.arrived, running_since: Instant::now() });
        (behind.saturating_sub(known).abs() > tolerance).then(|| behind.as_secs_f64().round())
    }

    /// How far `now` on this clock is behind, or nothing when that isn't known.
    #[must_use]
    pub fn behind(&self, now: Timestamp) -> SignedDuration {
        let Some(measured) = self.0 else { return SignedDuration::ZERO };
        let passed = measured.running_since.elapsed().try_into().unwrap_or(SignedDuration::MAX);
        let jumped = now.duration_since(measured.at).saturating_sub(passed).abs() > JUMP;
        if jumped { SignedDuration::ZERO } else { measured.behind }
    }
}

/// The server's time in the headers that curl saved, if it sent one that can be read.
#[must_use]
pub fn server_time(headers: &Path) -> Option<Timestamp> {
    let mut text = String::new();
    File::open(headers).ok()?.take(MAX_HEADER_BYTES).read_to_string(&mut text).ok()?;
    // From the end, because a proxy may have sent headers of its own first.
    let last = |wanted: &str| {
        let mut fields = text.lines().rev().filter_map(|line| line.split_once(':'));
        fields.find(|field| field.0.eq_ignore_ascii_case(wanted)).map(|field| field.1.trim())
    };
    let date = rfc2822::parse(last("date")?).ok()?.timestamp();
    // A copy kept on the way still has the date it was made, and says how old it is.
    let age: i64 = last("age").unwrap_or("0").parse().ok()?;
    date.checked_add(SignedDuration::from_secs(age)).ok()
}

#[cfg(test)]
#[expect(clippy::arithmetic_side_effects, reason = "small made-up times")]
mod tests {
    use super::*;

    fn fetched(seconds: i64) -> Fetched {
        let arrived = Timestamp::now();
        Fetched { asked: arrived - SignedDuration::from_secs(seconds), arrived }
    }

    fn after(from: Timestamp, seconds: i64) -> Timestamp {
        from + SignedDuration::from_secs(seconds)
    }

    #[test]
    fn a_wrong_clock_is_news_once_and_again_when_it_is_right() {
        let mut clock = Clock::default();
        let now = fetched(0);
        assert_eq!(clock.compare(after(now.arrived, 300), now), Some(300.0));
        assert_eq!(clock.behind(now.arrived).as_secs(), 300);
        assert_eq!(clock.compare(after(now.arrived, 301), now), None);
        assert_eq!(clock.compare(after(now.arrived, 1), now), Some(0.0));
        assert_eq!(clock.compare(after(now.arrived, -4000), now), Some(-4000.0));
    }

    #[test]
    fn a_slow_answer_is_not_a_wrong_clock() {
        let mut clock = Clock::default();
        let slow = fetched(50);
        assert_eq!(clock.compare(slow.asked, slow), None);
        assert_eq!(clock.compare(slow.arrived, slow), None);
        assert!(clock.behind(slow.arrived).is_zero());
    }

    #[test]
    fn a_clock_that_was_set_since_is_believed_again() {
        let mut clock = Clock::default();
        let now = fetched(0);
        clock.compare(after(now.arrived, 300), now);
        assert!(clock.behind(after(now.arrived, 300)).is_zero());
    }

    #[test]
    fn the_last_answer_counts_and_a_kept_copy_is_as_old_as_it_says() {
        let folder = tempfile::TempDir::new().unwrap();
        let headers = folder.path().join("headers");
        let read = |text: &str| {
            std::fs::write(&headers, text).unwrap();
            server_time(&headers).map(|time| time.to_string())
        };
        let proxy = "HTTP/1.1 200 OK\r\nDate: Sun, 27 Dec 2026 01:00:00 GMT\r\n\r\n";
        let answer = "HTTP/2 200 \r\ndate: Sun, 27 Dec 2026 23:15:27 GMT\r\n";
        assert_eq!(read(&format!("{proxy}{answer}")).unwrap(), "2026-12-27T23:15:27Z");
        assert_eq!(read(&format!("{answer}age: 60\r\n")).unwrap(), "2026-12-27T23:16:27Z");
        assert_eq!(read("date: soon\r\n"), None);
        assert_eq!(read("Content-Length: 5\r\n"), None);
    }
}
