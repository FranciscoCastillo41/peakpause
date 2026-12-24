//! Fetches the public call log and keeps the calls that still matter.

use std::fs::{self, File};
use std::io::{BufReader, ErrorKind};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};

use anyhow::{Context, Result, ensure};
use jiff::{SignedDuration, Timestamp};

use crate::call::{Decision, Site, Window, decide};
use crate::events::Event;
use crate::ledger::{LedgerReader, MAX_LEDGER_BYTES, Tip};

/// The whole log every time, changed or not, so there is no special case to go wrong.
const FETCH_EVERY: SignedDuration = SignedDuration::from_mins(15);
const MAX_FETCH_SECONDS: &str = "60";

#[derive(Debug)]
pub struct Feed {
    site: Site,
    download: Command,
    downloading: Option<Child>,
    checked: bool,
    last_started: Option<Timestamp>,
    arrived: PathBuf,
    kept: PathBuf,
    reader: LedgerReader,
    tip: Option<Tip>,
    decisions: [Option<Decision>; 2],
    trouble: String,
}

impl Feed {
    /// Starts from the log kept by an earlier run, so a restart works without a network.
    pub fn open(url: &str, site: Site, directory: &Path) -> Result<Self> {
        let arrived = directory.join("calls.arrived.jsonl");
        let mut feed = Self {
            site,
            download: curl(url, &arrived),
            downloading: None,
            checked: false,
            last_started: None,
            arrived,
            kept: directory.join("calls.jsonl"),
            reader: LedgerReader::default(),
            tip: None,
            decisions: [None; 2],
            trouble: String::new(),
        };
        match File::open(&feed.kept) {
            Ok(file) => {
                let kept = feed.kept.display().to_string();
                feed.take_in(file).with_context(|| format!("{kept} is damaged"))?;
            }
            Err(error) if error.kind() == ErrorKind::NotFound => {}
            Err(error) => return Err(error.into()),
        }
        Ok(feed)
    }

    /// Starts or finishes a download when it is time to. Returns what is worth logging.
    pub fn advance(&mut self, now: Timestamp) -> Result<Option<Event<'_>>> {
        let Some(child) = &mut self.downloading else {
            if self.quiet_for(now) <= SignedDuration::ZERO {
                self.last_started = Some(now);
                self.downloading = Some(self.download.spawn().context("cannot run curl")?);
            }
            return Ok(None);
        };
        let Some(status) = child.try_wait()? else { return Ok(None) };
        self.downloading = None;
        self.checked = true;
        let known = self.tip;
        let taken_in = if status.success() {
            self.take_in_arrived()
        } else {
            Err(anyhow::anyhow!("curl failed with {status}"))
        };
        if let Err(error) = taken_in {
            return Ok(self.refuse(format!("{error:#}")));
        }
        self.trouble.clear();
        Ok(self.newest_call().filter(|_| self.tip != known))
    }

    #[must_use]
    pub fn quiet_for(&self, now: Timestamp) -> SignedDuration {
        match (&self.downloading, self.last_started) {
            (Some(_), _) => SignedDuration::MAX,
            (None, None) => SignedDuration::ZERO,
            (None, Some(started)) => FETCH_EVERY.saturating_sub(now.duration_since(started)),
        }
    }

    /// True once a download has finished, well or badly.
    #[must_use]
    pub fn is_checked(&self) -> bool {
        self.checked
    }

    /// The pause in force, or the next one.
    #[must_use]
    pub fn pause(&self, now: Timestamp) -> Option<Window> {
        let windows = self.decisions.iter().flatten().filter_map(Decision::pause);
        windows.filter(|window| now < window.closes).min_by_key(|window| window.opens)
    }

    #[must_use]
    pub fn is_around_pause(&self, now: Timestamp) -> bool {
        let mut windows = self.decisions.iter().flatten().filter_map(Decision::pause);
        windows.any(|window| window.is_around(now))
    }

    fn newest_call(&self) -> Option<Event<'static>> {
        let newest = self.decisions[0]?;
        let pause = newest.pause();
        Some(Event::CallReceived {
            number: self.tip?.number,
            day: newest.day,
            opens: pause.map(|window| window.opens),
            closes: pause.map(|window| window.closes),
        })
    }

    fn take_in_arrived(&mut self) -> Result<()> {
        self.take_in(File::open(&self.arrived)?)?;
        Ok(fs::rename(&self.arrived, &self.kept)?)
    }

    /// Changes nothing unless the whole log is good.
    fn take_in(&mut self, log: File) -> Result<()> {
        let tip = self.reader.read(BufReader::new(log), self.tip)?;
        let mut decisions = [None; 2];
        for (decision, call) in decisions.iter_mut().zip(self.reader.latest_calls()) {
            *decision = Some(decide(call, self.site)?);
        }
        if let [Some(newest), Some(previous)] = decisions {
            ensure!(previous.day < newest.day, "{} already has a call", newest.day);
        }
        self.tip = tip;
        self.decisions = decisions;
        Ok(())
    }

    /// The same trouble is reported once, not every fifteen minutes.
    fn refuse(&mut self, reason: String) -> Option<Event<'_>> {
        let is_new = reason != self.trouble;
        self.trouble = reason;
        is_new.then_some(Event::CallsRefused { reason: &self.trouble })
    }
}

impl Drop for Feed {
    fn drop(&mut self) {
        if let Some(child) = &mut self.downloading {
            // It may have just finished, and it ends by itself within a minute anyway.
            drop(child.kill());
        }
    }
}

/// The system's own curl, so its TLS code is patched with the system and not by us.
fn curl(url: &str, output: &Path) -> Command {
    let mut command = Command::new("curl");
    command
        .args(["--disable", "--fail", "--silent", "--proto", "=https,file"])
        .args(["--max-time", MAX_FETCH_SECONDS, "--max-filesize"])
        .arg(MAX_LEDGER_BYTES.to_string())
        .arg("--output")
        .arg(output)
        .args(["--", url])
        .stdin(Stdio::null())
        .stdout(Stdio::null());
    command
}
