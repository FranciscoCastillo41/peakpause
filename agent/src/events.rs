//! The event log: one JSON object per line, on disk before the agent acts on it.

use std::fs::{File, OpenOptions};
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::path::Path;

use anyhow::{Context, Result};
use jiff::{Timestamp, civil::Date};
use serde::{Deserialize, Serialize};

use crate::price::Price;

/// Longer than any event whose text we choose. Error messages may grow it once.
const LINE_CAPACITY: usize = 512;
/// Far more than the agent writes in the day that the owner's limits look back on.
const HISTORY_BYTES: u64 = 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Cause {
    Call,
    Price,
    /// An earlier agent was killed and left its job behind.
    Leftover,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(tag = "event", rename_all = "snake_case")]
pub enum Event<'a> {
    /// A new call was checked. `opens` and `closes` are null when the site keeps running.
    CallReceived {
        number: u64,
        day: Date,
        opens: Option<Timestamp>,
        closes: Option<Timestamp>,
    },
    /// The call log could not be fetched or trusted. The calls already known stay in force.
    CallsRefused {
        reason: &'a str,
    },
    /// This machine's clock differs from the server's. Zero when it is right again.
    ClockWrong {
        seconds_behind: f64,
    },
    /// The price could not be fetched or trusted. The last one counts until it is 15 minutes old.
    PriceRefused {
        reason: &'a str,
    },
    /// What the price rule says changed. The price is null when there is no fresh one.
    PriceAdvice {
        off: bool,
        price: Option<Price>,
        priced_at: Option<Timestamp>,
    },
    Started,
    PauseRequested {
        because: Cause,
    },
    ShutdownRequested,
    Stopped {
        /// Unknown for a job that another agent started.
        saved: Option<bool>,
        killed: bool,
        seconds_to_stop: f64,
    },
    Crashed {
        code: Option<i32>,
        signal: Option<i32>,
        in_a_row: u32,
    },
    Finished,
    /// Average power while the job was in one state.
    Power {
        state: &'static str,
        seconds: f64,
        system_watts: f64,
        gpu_watts: f64,
    },
}

#[derive(Serialize)]
struct Line<'a> {
    at: Timestamp,
    #[serde(flatten)]
    event: &'a Event<'a>,
}

/// A `price_advice` line from an earlier run.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
pub struct PastAdvice {
    pub at: Timestamp,
    pub off: bool,
    pub price: Option<Price>,
}

/// The price advice in the last part of the log. Other lines don't have its fields, and a line that was
/// cut off by a crash isn't whole, so both are left out.
pub fn past_advice(path: &Path) -> Result<Vec<PastAdvice>> {
    let mut log = File::open(path)?;
    let start = log.metadata()?.len().saturating_sub(HISTORY_BYTES);
    log.seek(SeekFrom::Start(start))?;
    let mut advice = Vec::new();
    for line in BufReader::new(log.take(HISTORY_BYTES)).split(b'\n') {
        advice.extend(serde_json::from_slice::<PastAdvice>(&line?));
    }
    Ok(advice)
}

#[derive(Debug)]
pub struct EventLog {
    file: File,
    line: Vec<u8>,
}

impl EventLog {
    /// Refuses a log that another agent is writing, so two agents never run the same job.
    pub fn open(path: &Path) -> Result<Self> {
        let file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(path)
            .with_context(|| format!("cannot open {}", path.display()))?;
        file.try_lock().with_context(|| format!("another agent uses {}", path.display()))?;
        Ok(Self { file, line: Vec::with_capacity(LINE_CAPACITY) })
    }

    pub fn write(&mut self, at: Timestamp, event: &Event) -> Result<()> {
        self.line.clear();
        serde_json::to_writer(&mut self.line, &Line { at, event })?;
        self.line.push(b'\n');
        self.file.write_all(&self.line)?;
        self.file.sync_data()?;
        Ok(())
    }
}
