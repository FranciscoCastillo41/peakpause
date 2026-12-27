//! Fetches the public call log and keeps the calls that still matter.

use std::fs::{self, File};
use std::io::{BufReader, ErrorKind};
use std::path::{Path, PathBuf};

use anyhow::{Context, Error, Result, ensure};
use jiff::{SignedDuration, Timestamp};

use crate::call::{Decision, Site, Window, decide};
use crate::clock::{Clock, server_time};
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
    /// Why the log kept by an earlier run was of no use.
    damage: Option<Error>,
    clock: Clock,
    clock_news: Option<f64>,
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
            damage: None,
            clock: Clock::default(),
            clock_news: None,
        };
        match File::open(&feed.kept) {
            Ok(file) => {
                feed.damage = feed.take_in(file).context("the saved calls are damaged").err();
            }
            Err(error) if error.kind() == ErrorKind::NotFound => {}
            Err(error) => return Err(error.into()),
        }
        Ok(feed)
    }

    /// Starts or finishes a download when it is time to. Returns what is worth logging.
    pub fn advance(&mut self, now: Timestamp) -> Result<Option<Event<'_>>> {
        if let Some(damage) = self.damage.take() {
            let reason = self.trouble.report(&damage);
            return Ok(reason.map(|reason| Event::CallsRefused { reason }));
        }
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
        self.check_clock(now);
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

    /// Says how far the clock of this machine is behind, when that changed.
    pub fn clock_news(&mut self) -> Option<Event<'static>> {
        self.clock_news.take().map(|seconds_behind| Event::ClockWrong { seconds_behind })
    }

    /// The pause in force, or the next one, in the time of this machine's clock.
    #[must_use]
    pub fn pause(&self, now: Timestamp) -> Option<Window> {
        let windows = self.decisions.iter().flatten().filter_map(|decision| decision.pause);
        let behind = self.clock.behind(now);
        let here = windows.filter_map(|window| window.earlier(behind));
        here.filter(|window| now < window.closes).min_by_key(|window| window.opens)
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
        let file = File::open(arrived)?;
        // Otherwise a power cut can leave the new name on a file that was never written out.
        file.sync_all()?;
        self.take_in(file)?;
        Ok(fs::rename(arrived, &self.kept)?)
    }

    /// A log that comes from a file has no headers, and then nothing is known.
    fn check_clock(&mut self, now: Timestamp) {
        if let Some((headers, fetched)) = self.download.headers(now)
            && let Some(server) = server_time(headers)
        {
            self.clock_news = self.clock.compare(server, fetched);
        }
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_slow_clock_moves_the_pause_to_the_right_moment() {
        let directory = tempfile::TempDir::new().unwrap();
        let mut feed = Feed::open("file:///nothing", Site::Cheap, directory.path()).unwrap();
        let now = Timestamp::now();
        let after = |minutes| now.checked_add(SignedDuration::from_mins(minutes)).unwrap();
        let window = Window { opens: after(20), closes: after(80) };
        feed.decisions[0] =
            Some(Decision { day: jiff::civil::date(2027, 1, 5), pause: Some(window) });
        assert_eq!(feed.pause(now), Some(window));

        let fetched = crate::clock::Fetched { asked: now, arrived: now };
        assert_eq!(feed.clock.compare(after(5), fetched), Some(300.0));
        assert_eq!(feed.pause(now), Some(Window { opens: after(15), closes: after(75) }));
    }
}
