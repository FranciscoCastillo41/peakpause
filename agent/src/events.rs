//! The event log: one JSON object per line, on disk before the agent acts on it.

use std::fs::{File, OpenOptions};
use std::io::Write;
use std::path::Path;

use anyhow::{Context, Result};
use jiff::{Timestamp, civil::Date};
use serde::Serialize;

/// Longer than any event whose text we choose. Error messages may grow it once.
const LINE_CAPACITY: usize = 512;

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
    Started,
    PauseRequested,
    ShutdownRequested,
    Stopped {
        saved: bool,
        killed: bool,
        seconds_to_stop: f64,
    },
    Crashed {
        code: Option<i32>,
        signal: Option<i32>,
        in_a_row: u32,
    },
    Finished,
    /// The agent was awake from `since` to `until`, and the job was in one state. The watts are
    /// averages, and null without a meter.
    Awake {
        since: Timestamp,
        until: Timestamp,
        state: &'static str,
        system_watts: Option<f64>,
        gpu_watts: Option<f64>,
    },
}

#[derive(Serialize)]
struct Line<'a> {
    at: Timestamp,
    #[serde(flatten)]
    event: &'a Event<'a>,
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
