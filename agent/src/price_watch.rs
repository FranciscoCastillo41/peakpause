//! Follows ERCOT's price for one zone and says when the site should be off for it.

use std::fs::File;
use std::io::Read;
use std::path::Path;

use anyhow::{Result, ensure};
use jiff::{SignedDuration, Timestamp};

use crate::download::{Download, Trouble};
use crate::ercot::{Zone, read_page};
use crate::events::{Event, PastAdvice};
use crate::price::{Limits, PriceRule, Reading};

/// ERCOT lets others keep a copy of the page for a minute, so asking more often shows nothing new.
const FETCH_EVERY: SignedDuration = SignedDuration::from_mins(1);
/// The page has 8 KB.
const MAX_PAGE_BYTES: u64 = 64 * 1024;
/// The rule counts whole seconds, so looking again sooner can't change its mind.
const SHORTEST_LOOK: SignedDuration = SignedDuration::from_secs(1);

#[derive(Debug, Clone, Copy)]
pub struct PriceSettings {
    pub zone: Zone,
    pub limits: Limits,
    /// False for advice only: the log says what the rule would do, and the job keeps running.
    pub may_pause: bool,
}

#[derive(Debug)]
pub struct PriceWatch {
    settings: PriceSettings,
    download: Download,
    page: String,
    newest: Option<Reading>,
    rule: PriceRule,
    is_off: bool,
    trouble: Trouble,
}

impl PriceWatch {
    #[must_use]
    pub fn new(
        url: &str,
        settings: PriceSettings,
        directory: &Path,
        history: &[PastAdvice],
    ) -> Self {
        let mut rule = PriceRule::new(settings.limits);
        for past in history {
            rule.remember(past.at, past.off, past.price);
        }
        let arrived = directory.join("prices.arrived.html");
        Self {
            settings,
            download: Download::new(url, arrived, MAX_PAGE_BYTES, FETCH_EVERY),
            page: String::new(),
            newest: None,
            rule,
            is_off: history.last().is_some_and(|past| past.off),
            trouble: Trouble::default(),
        }
    }

    /// Fetches the price when it is time to. Returns trouble worth logging.
    pub fn advance(&mut self, now: Timestamp) -> Result<Option<Event<'_>>> {
        let page = match self.download.advance(now)? {
            None => return Ok(None),
            Some(ended) => ended.and_then(|file| read_text(file, &mut self.page)),
        };
        if let Err(error) = page.and_then(|()| self.take_in(now)) {
            let reason = self.trouble.report(&error);
            return Ok(reason.map(|reason| Event::PriceRefused { reason }));
        }
        self.trouble.is_over();
        Ok(None)
    }

    /// Asks the rule. Returns its advice when that changed.
    pub fn advise(&mut self, now: Timestamp) -> Option<Event<'static>> {
        if !self.download.has_finished_once() {
            return None;
        }
        // The rule counts whole seconds, so a look in the middle of one would lose the rest.
        let now = Timestamp::from_second(now.as_second()).unwrap_or(now);
        let is_off = self.rule.is_off(now, self.newest);
        if is_off == self.is_off {
            return None;
        }
        self.is_off = is_off;
        let known = self.newest.filter(|reading| reading.is_fresh(now));
        Some(Event::PriceAdvice {
            off: is_off,
            price: known.map(|reading| reading.price),
            priced_at: known.map(|reading| reading.at),
        })
    }

    /// True once the job may start without starting into a high price.
    #[must_use]
    pub fn is_checked(&self) -> bool {
        !self.settings.may_pause || self.download.has_finished_once()
    }

    /// True while the job has to be off because of the price.
    #[must_use]
    pub fn must_be_off(&self) -> bool {
        self.settings.may_pause && self.is_off
    }

    #[must_use]
    pub fn quiet_for(&self, now: Timestamp) -> SignedDuration {
        let until_fetch = self.download.quiet_for(now);
        let pause_left = self.rule.pause_left(now).filter(|_| self.download.has_finished_once());
        pause_left.map_or(until_fetch, |left| until_fetch.min(left.max(SHORTEST_LOOK)))
    }

    /// ERCOT's page sometimes shows an older copy of itself after a newer one, so only a newer price
    /// replaces the last.
    fn take_in(&mut self, now: Timestamp) -> Result<()> {
        let reading = read_page(&self.page, self.settings.zone)?;
        ensure!(reading.is_fresh(now), "the price is from {}, not the last 15 minutes", reading.at);
        if self.newest.is_none_or(|newest| newest.at < reading.at) {
            self.newest = Some(reading);
        }
        Ok(())
    }
}

fn read_text(file: &Path, text: &mut String) -> Result<()> {
    text.clear();
    File::open(file)?.take(MAX_PAGE_BYTES).read_to_string(text)?;
    Ok(())
}
