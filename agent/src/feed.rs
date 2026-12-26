//! Fetches the public call log and keeps the calls that still matter.

use std::fs::{self, File};
use std::io::{BufReader, ErrorKind};
use std::path::{Path, PathBuf};

use anyhow::{Context, Result, ensure};
use jiff::{SignedDuration, Timestamp};

use crate::call::{Decision, Site, Window, decide};
use crate::download::{Download, Trouble};
use crate::events::Event;
use crate::ledger::{LedgerReader, MAX_LEDGER_BYTES, Tip};

/// The whole log every time, changed or not, so there is no special case to go wrong.
const FETCH_EVERY: SignedDuration = SignedDuration::from_mins(15);

#[derive(Debug)]
pub struct Feed {
    site: Site,
    download: Download,
    kept: PathBuf,
    reader: LedgerReader,
    tip: Option<Tip>,
    decisions: [Option<Decision>; 2],
    trouble: Trouble,
}

impl Feed {
    /// Starts from the log kept by an earlier run, so a restart works without a network.
    pub fn open(url: &str, site: Site, directory: &Path) -> Result<Self> {
        let arrived = directory.join("calls.arrived.jsonl");
        let mut feed = Self {
            site,
            download: Download::new(url, arrived, MAX_LEDGER_BYTES, FETCH_EVERY),
            kept: directory.join("calls.jsonl"),
            reader: LedgerReader::default(),
            tip: None,
            decisions: [None; 2],
            trouble: Trouble::default(),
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
        let known = self.tip;
        let arrived = match self.download.advance(now)? {
            None => return Ok(None),
            Some(ended) => ended.map(Path::to_owned),
        };
        if let Err(error) = arrived.and_then(|file| self.take_in_arrived(&file)) {
            let reason = self.trouble.report(&error);
            return Ok(reason.map(|reason| Event::CallsRefused { reason }));
        }
        self.trouble.is_over();
        Ok(self.newest_call().filter(|_| self.tip != known))
    }

    #[must_use]
    pub fn quiet_for(&self, now: Timestamp) -> SignedDuration {
        self.download.quiet_for(now)
    }

    /// True once a download has finished, well or badly.
    #[must_use]
    pub fn is_checked(&self) -> bool {
        self.download.has_finished_once()
    }

    /// The pause in force, or the next one.
    #[must_use]
    pub fn pause(&self, now: Timestamp) -> Option<Window> {
        let windows = self.decisions.iter().flatten().filter_map(|decision| decision.pause);
        windows.filter(|window| now < window.closes).min_by_key(|window| window.opens)
    }

    fn newest_call(&self) -> Option<Event<'static>> {
        let [Some(Decision { day, pause }), _] = self.decisions else { return None };
        Some(Event::CallReceived {
            number: self.tip?.number,
            day,
            opens: pause.map(|window| window.opens),
            closes: pause.map(|window| window.closes),
        })
    }

    fn take_in_arrived(&mut self, arrived: &Path) -> Result<()> {
        self.take_in(File::open(arrived)?)?;
        Ok(fs::rename(arrived, &self.kept)?)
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
}
