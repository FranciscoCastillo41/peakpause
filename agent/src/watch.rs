//! Keeps account of when the agent was awake, and what the machine drew meanwhile.

use std::time::{Duration, Instant};

use jiff::{SignedDuration, Timestamp};

use crate::events::Event;
use crate::power::{Meter, Reading};

const LONGEST_STRETCH: SignedDuration = SignedDuration::from_mins(5);
const LONGEST_STRETCH_AROUND_PAUSE: SignedDuration = SignedDuration::from_mins(1);
/// The agent wakes up every 30 seconds, so a longer silence means that the machine slept.
const LONGEST_SILENCE: SignedDuration = SignedDuration::from_secs(60);
/// The meter divides energy by time, so two readings in a row would give nonsense.
const SHORTEST_READING: Duration = Duration::from_secs(1);

#[derive(Debug)]
pub struct Watch {
    meter: Option<Meter>,
    last_reading: Instant,
    since: Timestamp,
    until: Timestamp,
    measured_seconds: f64,
    system_joules: f64,
    gpu_joules: f64,
}

impl Watch {
    #[must_use]
    pub fn start(now: Timestamp) -> Self {
        Self {
            meter: Meter::open(),
            last_reading: Instant::now(),
            since: now,
            until: now,
            measured_seconds: 0.0,
            system_joules: 0.0,
            gpu_joules: 0.0,
        }
    }

    /// Call at every wake-up. Ends the stretch before a sleep, which must not count as awake.
    pub fn look(&mut self, now: Timestamp, state: &'static str) -> Option<Event<'static>> {
        let silence = now.duration_since(self.until);
        if silence.is_negative() || silence > LONGEST_SILENCE {
            let before = self.take(state);
            self.since = now;
            self.until = now;
            self.last_reading = Instant::now();
            // Forgets what was drawn while asleep.
            drop(self.meter.as_mut().and_then(Meter::read));
            return before;
        }
        self.until = now;
        self.measure();
        None
    }

    #[must_use]
    pub fn is_due(&self, around_pause: bool) -> bool {
        let longest = if around_pause { LONGEST_STRETCH_AROUND_PAUSE } else { LONGEST_STRETCH };
        self.until.duration_since(self.since) >= longest
    }

    /// The stretch so far, if any time passed. The next one starts where it ends.
    pub fn take(&mut self, state: &'static str) -> Option<Event<'static>> {
        let since = std::mem::replace(&mut self.since, self.until);
        let seconds = std::mem::take(&mut self.measured_seconds);
        let system_joules = std::mem::take(&mut self.system_joules);
        let gpu_joules = std::mem::take(&mut self.gpu_joules);
        let average = |joules: f64| (seconds > 0.0).then(|| joules / seconds);
        (since < self.until).then(|| Event::Awake {
            since,
            until: self.until,
            state,
            system_watts: average(system_joules),
            gpu_watts: average(gpu_joules),
        })
    }

    fn measure(&mut self) {
        let elapsed = self.last_reading.elapsed();
        if elapsed < SHORTEST_READING {
            return;
        }
        self.last_reading = Instant::now();
        if let Some(reading) = self.meter.as_mut().and_then(Meter::read) {
            self.add(reading, elapsed.as_secs_f64());
        }
    }

    fn add(&mut self, reading: Reading, seconds: f64) {
        self.measured_seconds += seconds;
        self.system_joules += reading.system_watts * seconds;
        self.gpu_joules += reading.gpu_watts * seconds;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(second: i64) -> Timestamp {
        Timestamp::from_second(second).unwrap()
    }

    /// Without a meter, so that a real reading can't mix with the made-up ones.
    fn watch(second: i64) -> Watch {
        Watch { meter: None, ..Watch::start(at(second)) }
    }

    fn stretch(event: Option<Event>) -> (i64, i64) {
        let Some(Event::Awake { since, until, .. }) = event else { panic!("{event:?}") };
        (since.as_second(), until.as_second())
    }

    #[test]
    fn a_longer_reading_weighs_more() {
        let mut watch = watch(0);
        assert_eq!(watch.look(at(40), "running"), None);
        watch.add(Reading { system_watts: 40.0, gpu_watts: 20.0 }, 30.0);
        watch.add(Reading { system_watts: 10.0, gpu_watts: 0.0 }, 10.0);
        let average = Event::Awake {
            since: at(0),
            until: at(40),
            state: "running",
            system_watts: Some(32.5),
            gpu_watts: Some(15.0),
        };
        assert_eq!(watch.take("running"), Some(average));
        assert_eq!(watch.take("running"), None);
    }

    #[test]
    fn a_sleeping_machine_does_not_count_as_awake() {
        let mut watch = watch(0);
        assert_eq!(watch.look(at(30), "stopped"), None);
        assert_eq!(stretch(watch.look(at(7230), "stopped")), (0, 30));
        assert_eq!(watch.look(at(7260), "stopped"), None);
        assert_eq!(stretch(watch.take("stopped")), (7230, 7260));
    }

    #[test]
    fn a_clock_set_back_starts_a_new_stretch() {
        let mut watch = watch(1000);
        assert_eq!(watch.look(at(1030), "running"), None);
        assert_eq!(stretch(watch.look(at(500), "running")), (1000, 1030));
        assert_eq!(watch.look(at(530), "running"), None);
        assert_eq!(stretch(watch.take("running")), (500, 530));
    }

    #[test]
    fn stretches_are_shorter_around_a_pause() {
        let mut watch = watch(0);
        for (second, around_pause, otherwise) in
            [(30, false, false), (60, true, false), (300, true, true)]
        {
            watch.until = at(second);
            assert_eq!((watch.is_due(true), watch.is_due(false)), (around_pause, otherwise));
        }
    }
}
