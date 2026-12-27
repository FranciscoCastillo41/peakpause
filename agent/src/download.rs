//! Fetches one file on a fixed schedule, without waiting for it.

use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};

use anyhow::{Context, Error, Result, ensure};
use jiff::{SignedDuration, Timestamp};

use crate::clock::Fetched;

const MAX_FETCH_SECONDS: &str = "60";

#[derive(Debug)]
pub struct Download {
    curl: Command,
    every: SignedDuration,
    arrived: PathBuf,
    headers: PathBuf,
    running: Option<Child>,
    last_started: Option<Timestamp>,
    finished_once: bool,
}

impl Download {
    pub fn new(url: &str, arrived: PathBuf, max_bytes: u64, every: SignedDuration) -> Self {
        let headers = arrived.with_extension("headers");
        let mut curl = curl(&arrived, max_bytes);
        curl.arg("--dump-header").arg(&headers).args(["--", url]);
        Self {
            curl,
            every,
            arrived,
            headers,
            running: None,
            last_started: None,
            finished_once: false,
        }
    }

    /// Starts or finishes a download when it is time to. Once one has ended, returns the file or why
    /// there is none.
    pub fn advance(&mut self, now: Timestamp) -> Result<Option<Result<&Path>>> {
        let Some(child) = &mut self.running else {
            if self.quiet_for(now) <= SignedDuration::ZERO {
                self.last_started = Some(now);
                self.running = Some(self.curl.spawn().context("cannot run curl")?);
            }
            return Ok(None);
        };
        let Some(status) = child.try_wait()? else { return Ok(None) };
        self.running = None;
        self.finished_once = true;
        let ended = || {
            ensure!(status.success(), "curl failed with {status}");
            Ok(self.arrived.as_path())
        };
        Ok(Some(ended()))
    }

    pub fn quiet_for(&self, now: Timestamp) -> SignedDuration {
        match (&self.running, self.last_started) {
            (Some(_), _) => SignedDuration::MAX,
            (None, None) => SignedDuration::ZERO,
            (None, Some(started)) => self.every.saturating_sub(now.duration_since(started)),
        }
    }

    /// The headers of the last download, and when it ran if it ended at `now`.
    pub fn headers(&self, now: Timestamp) -> Option<(&Path, Fetched)> {
        Some((&self.headers, Fetched { asked: self.last_started?, arrived: now }))
    }

    /// True once a download has ended, well or badly.
    pub fn has_finished_once(&self) -> bool {
        self.finished_once
    }
}

impl Drop for Download {
    fn drop(&mut self) {
        if let Some(child) = &mut self.running {
            // It may have just finished, and it ends by itself within a minute anyway.
            drop(child.kill());
        }
    }
}

/// The system's own curl, so its TLS code is patched with the system and not by us.
fn curl(output: &Path, max_bytes: u64) -> Command {
    let mut command = Command::new("curl");
    command
        .args(["--disable", "--fail", "--silent", "--proto", "=https,file"])
        .args(["--max-time", MAX_FETCH_SECONDS, "--max-filesize"])
        .arg(max_bytes.to_string())
        .arg("--output")
        .arg(output)
        .stdin(Stdio::null())
        .stdout(Stdio::null());
    command
}

/// The last thing that went wrong, so the same trouble is reported once and not every time.
#[derive(Debug, Default)]
pub struct Trouble(String);

impl Trouble {
    pub fn is_over(&mut self) {
        self.0.clear();
    }

    /// The reason, if it is a new one.
    pub fn report(&mut self, error: &Error) -> Option<&str> {
        let reason = format!("{error:#}");
        let is_new = reason != self.0;
        self.0 = reason;
        is_new.then_some(&self.0)
    }
}
