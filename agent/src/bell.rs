//! Sleeps until something happens, instead of looking again and again.

use std::io::{ErrorKind, Read};
use std::os::unix::net::UnixStream;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use anyhow::Result;
use signal_hook::consts::{SIGCHLD, SIGHUP, SIGINT, SIGTERM};

/// The system refuses a timeout of zero.
const SHORTEST_WAIT: Duration = Duration::from_millis(1);
/// Timers stand still while a laptop sleeps, so look at the clock at least this often.
const LONGEST_WAIT: Duration = Duration::from_secs(30);

#[derive(Debug)]
pub struct Bell {
    signals: UnixStream,
    shutdown: Arc<AtomicBool>,
}

impl Bell {
    /// Rings when a child process exits or the agent is told to stop.
    pub fn install() -> Result<Self> {
        let (signals, writer) = UnixStream::pair()?;
        let shutdown = Arc::new(AtomicBool::new(false));
        for signal in [SIGTERM, SIGINT, SIGHUP] {
            signal_hook::flag::register(signal, Arc::clone(&shutdown))?;
            signal_hook::low_level::pipe::register(signal, writer.try_clone()?)?;
        }
        signal_hook::low_level::pipe::register(SIGCHLD, writer)?;
        Ok(Self { signals, shutdown })
    }

    #[must_use]
    pub fn shutdown_requested(&self) -> bool {
        self.shutdown.load(Ordering::Relaxed)
    }

    pub fn wait(&mut self, at_most: Duration) -> Result<()> {
        let timeout = at_most.clamp(SHORTEST_WAIT, LONGEST_WAIT);
        self.signals.set_read_timeout(Some(timeout))?;
        match self.signals.read(&mut [0; 64]) {
            Ok(_rings) => Ok(()),
            Err(error) => match error.kind() {
                ErrorKind::WouldBlock | ErrorKind::TimedOut | ErrorKind::Interrupted => Ok(()),
                _ => Err(error.into()),
            },
        }
    }
}
