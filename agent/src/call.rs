//! What one evening call means for one kind of site.

use anyhow::{Result, ensure};
use clap::ValueEnum;
use jiff::{SignedDuration, Timestamp, civil::Date};
use serde::Deserialize;

const MAX_WINDOW_HOURS: u8 = 12;

/// The three sites each call is made for, by what an hour without power costs them.
#[derive(Debug, Clone, Copy, PartialEq, Eq, ValueEnum)]
pub enum Site {
    /// $40 per `MWh`
    Cheap,
    /// $100 per `MWh`
    Middle,
    /// $250 per `MWh`
    Costly,
}

/// The job must be off from `opens` until `closes`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Window {
    pub opens: Timestamp,
    pub closes: Timestamp,
}

impl Window {
    /// How long before and after a pause the power is logged by the minute, and reported.
    pub const MARGIN: SignedDuration = SignedDuration::from_hours(2);

    #[must_use]
    pub fn is_around(&self, now: Timestamp) -> bool {
        now.duration_since(self.opens) >= -Self::MARGIN
            && now.duration_since(self.closes) < Self::MARGIN
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Decision {
    pub day: Date,
    pub window: Window,
    pub pauses: bool,
}

impl Decision {
    #[must_use]
    pub fn pause(&self) -> Option<Window> {
        self.pauses.then_some(self.window)
    }
}

#[derive(Deserialize)]
struct Call {
    day: Date,
    made_at: Timestamp,
    window_opens: Timestamp,
    window_hours: u8,
    sites: Sites,
}

#[derive(Deserialize)]
struct Sites {
    cheap: SiteCall,
    middle: SiteCall,
    costly: SiteCall,
}

#[derive(Deserialize)]
struct SiteCall {
    pause: PauseByMethod,
}

#[derive(Deserialize)]
struct PauseByMethod {
    forecast: bool,
}

pub fn decide(call: &[u8], site: Site) -> Result<Decision> {
    let call: Call = serde_json::from_slice(call)?;
    let hours = call.window_hours;
    ensure!((1..=MAX_WINDOW_HOURS).contains(&hours), "a window of {hours} hours");
    ensure!(call.made_at < call.window_opens, "the call for {} came too late", call.day);
    let window = Window {
        opens: call.window_opens,
        closes: call.window_opens.checked_add(SignedDuration::from_hours(hours.into()))?,
    };
    let site = match site {
        Site::Cheap => call.sites.cheap,
        Site::Middle => call.sites.middle,
        Site::Costly => call.sites.costly,
    };
    Ok(Decision { day: call.day, window, pauses: site.pause.forecast })
}

#[cfg(test)]
mod tests {
    use super::*;

    const CALL: &str = r#"{"day": "2027-02-05", "made_at": "2027-02-04T19:00:00-06:00",
        "window_opens": "2027-02-05T07:00:00-06:00", "window_hours": 2, "sites": {
        "cheap": {"pause": {"forecast": true, "ercot_rule": false}},
        "middle": {"pause": {"forecast": false, "ercot_rule": true}},
        "costly": {"pause": {"forecast": false, "ercot_rule": false}}}}"#;

    #[test]
    fn each_site_follows_its_own_forecast_call() {
        let window = Window {
            opens: "2027-02-05T13:00:00Z".parse().unwrap(),
            closes: "2027-02-05T15:00:00Z".parse().unwrap(),
        };
        assert_eq!(decide(CALL.as_bytes(), Site::Cheap).unwrap().pause(), Some(window));
        assert_eq!(decide(CALL.as_bytes(), Site::Middle).unwrap().pause(), None);
        assert_eq!(decide(CALL.as_bytes(), Site::Costly).unwrap().pause(), None);
    }

    #[test]
    fn around_a_pause_ends_two_hours_after_it() {
        let at = |second| Timestamp::from_second(second).unwrap();
        let window = Window { opens: at(100_000), closes: at(107_200) };
        for (second, around) in [(92_799, false), (92_800, true), (114_399, true), (114_400, false)]
        {
            assert_eq!(window.is_around(at(second)), around, "at {second}");
        }
    }

    #[test]
    fn a_call_that_cannot_be_right_is_refused() {
        for (from, to, reason) in [
            (r#""window_hours": 2"#, r#""window_hours": 0"#, "a window of 0 hours"),
            (r#""window_hours": 2"#, r#""window_hours": 13"#, "a window of 13 hours"),
            ("2027-02-04T19", "2027-02-05T19", "came too late"),
            ("07:00:00-06:00", "07:00:00", "offset"),
            ("costly", "other", "missing field `costly`"),
        ] {
            let error = decide(CALL.replace(from, to).as_bytes(), Site::Cheap).unwrap_err();
            assert!(error.to_string().contains(reason), "{error}");
        }
    }
}
