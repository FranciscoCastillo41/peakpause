//! The stand-in job. It does no work, says that it is alive, and takes a while to save.

use std::os::unix::net::UnixDatagram;
use std::path::Path;
use std::process;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread::sleep;
use std::time::{Duration, Instant};

use anyhow::Result;
use signal_hook::consts::SIGTERM;

const EVERY: Duration = Duration::from_millis(250);
const EXIT_SAVED: i32 = 75;

pub fn run(socket: &Path, site: usize, save_seconds: u64) -> Result<()> {
    let asked = Arc::new(AtomicBool::new(false));
    signal_hook::flag::register(SIGTERM, Arc::clone(&asked))?;
    let referee = UnixDatagram::unbound()?;
    referee.connect(socket)?;
    let sign = format!("{site} {}", process::id());
    let mut saving_since = None;
    loop {
        referee.send(sign.as_bytes())?;
        if asked.load(Ordering::Relaxed) {
            let since = *saving_since.get_or_insert_with(Instant::now);
            if since.elapsed().as_secs() >= save_seconds {
                process::exit(EXIT_SAVED);
            }
        }
        sleep(EVERY);
    }
}
