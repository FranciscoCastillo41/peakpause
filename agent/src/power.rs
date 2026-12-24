//! Reads what the machine draws, where the system can tell.

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Reading {
    pub system_watts: f64,
    pub gpu_watts: f64,
}

#[cfg(target_os = "macos")]
pub struct Meter(macmon::Sampler);

#[cfg(target_os = "macos")]
impl Meter {
    pub fn open() -> Option<Self> {
        macmon::Sampler::new().ok().map(Self)
    }

    /// The GPU figure covers the time since the last reading. The system figure is of this moment.
    pub fn read(&mut self) -> Option<Reading> {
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
pub struct Meter;

#[cfg(not(target_os = "macos"))]
impl Meter {
    pub fn open() -> Option<Self> {
        None
    }

    #[expect(clippy::unused_self, reason = "the same shape as on a Mac")]
    pub fn read(&mut self) -> Option<Reading> {
        None
    }
}
