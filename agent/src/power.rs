//! What the machine draws, averaged over each state of the job.

use std::time::{Duration, Instant};

use crate::events::Event;

const LONGEST_SUMMARY: Duration = Duration::from_mins(5);
/// The meter divides energy by time, so two readings in a row would give nonsense.
const SHORTEST_READING: Duration = Duration::from_secs(1);

#[derive(Debug, Clone, Copy, PartialEq)]
struct Reading {
    system_watts: f64,
    gpu_watts: f64,
}

#[derive(Debug)]
pub struct PowerAverage {
    meter: Option<Meter>,
    last_read: Instant,
    seconds: f64,
    system_joules: f64,
    gpu_joules: f64,
}

impl PowerAverage {
    #[must_use]
    pub fn start() -> Self {
        Self {
            meter: Meter::open(),
            last_read: Instant::now(),
            seconds: 0.0,
            system_joules: 0.0,
            gpu_joules: 0.0,
        }
    }

    pub fn read(&mut self) {
        let elapsed = self.last_read.elapsed();
        if elapsed < SHORTEST_READING {
            return;
        }
        self.last_read = Instant::now();
        if let Some(reading) = self.meter.as_mut().and_then(Meter::read) {
            self.add(reading, elapsed.as_secs_f64());
        }
    }

    #[must_use]
    pub fn is_due(&self) -> bool {
        self.seconds >= LONGEST_SUMMARY.as_secs_f64()
    }

    /// The average since the last call, if anything was measured.
    pub fn take(&mut self, state: &'static str) -> Option<Event<'static>> {
        let seconds = std::mem::take(&mut self.seconds);
        let system_joules = std::mem::take(&mut self.system_joules);
        let gpu_joules = std::mem::take(&mut self.gpu_joules);
        (seconds > 0.0).then(|| Event::Power {
            state,
            seconds,
            system_watts: system_joules / seconds,
            gpu_watts: gpu_joules / seconds,
        })
    }

    fn add(&mut self, reading: Reading, seconds: f64) {
        self.seconds += seconds;
        self.system_joules += reading.system_watts * seconds;
        self.gpu_joules += reading.gpu_watts * seconds;
    }
}

#[cfg(target_os = "macos")]
struct Meter(macmon::Sampler);

#[cfg(target_os = "macos")]
impl Meter {
    fn open() -> Option<Self> {
        macmon::Sampler::new().ok().map(Self)
    }

    /// The GPU figure covers the time since the last reading. The system figure is of this moment.
    fn read(&mut self) -> Option<Reading> {
        let metrics = self.0.get_metrics_now().ok()?;
        // A virtual machine has no sensor and reports zero.
        (metrics.sys_power > 0.0).then(|| Reading {
            system_watts: metrics.sys_power.into(),
            gpu_watts: metrics.gpu_power.into(),
        })
    }
}

#[cfg(target_os = "macos")]
impl std::fmt::Debug for Meter {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Meter")
    }
}

#[cfg(not(target_os = "macos"))]
#[derive(Debug)]
struct Meter;

#[cfg(not(target_os = "macos"))]
impl Meter {
    fn open() -> Option<Self> {
        None
    }

    #[expect(clippy::unused_self, reason = "the same shape as on a Mac")]
    fn read(&mut self) -> Option<Reading> {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_longer_reading_weighs_more() {
        let mut power = PowerAverage::start();
        power.add(Reading { system_watts: 40.0, gpu_watts: 20.0 }, 30.0);
        power.add(Reading { system_watts: 10.0, gpu_watts: 0.0 }, 10.0);
        let average =
            Event::Power { state: "running", seconds: 40.0, system_watts: 32.5, gpu_watts: 15.0 };
        assert_eq!(power.take("running"), Some(average));
        assert_eq!(power.take("running"), None);
    }
}
