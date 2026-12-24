//! Turns the private event log into one public line for each finished day.
//!
//! A line is built from the fields of `Day` and nothing else, so names, folders and error messages
//! can't leak into it. The only text taken from a log is a fingerprint, and it must look like one.

use std::fs::{File, OpenOptions};
use std::io::{BufRead, BufReader, ErrorKind, Read, Write};
use std::path::Path;

use anyhow::{Context, Result, ensure};
use jiff::{SignedDuration, Timestamp, civil::Date};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

use crate::call::{Decision, Site, Window, decide};
use crate::ledger::LedgerReader;

const MAX_LINE_BYTES: u64 = 64 * 1024;
/// A job that is killed at the opening is gone a moment after it.
const GRACE: SignedDuration = SignedDuration::from_secs(5);
/// As long as a restart of the agent may take.
const LONGEST_GAP: SignedDuration = SignedDuration::from_secs(60);
/// The agent never asks earlier than this.
const EARLIEST_ASK: SignedDuration = SignedDuration::from_hours(1);
const MINUTE: SignedDuration = SignedDuration::from_mins(1);
const LEAST_MEASURED_SECONDS: f64 = 30.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Outcome {
    Paused,
    Late,
    Missed,
    KeptRunning,
    MacOff,
    NoCall,
}

/// Everything that becomes public. A field is null when it didn't happen or isn't known.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Day {
    pub day: Date,
    pub call: Option<u64>,
    pub result: Outcome,
    pub opens: Option<Timestamp>,
    pub closes: Option<Timestamp>,
    pub asked: Option<Timestamp>,
    pub gone: Option<Timestamp>,
    pub back: Option<Timestamp>,
    pub killed: bool,
    pub stopped_at_step: Option<u64>,
    pub fingerprint: Option<String>,
    pub resumed_at_step: Option<u64>,
    pub resumed_fingerprint: Option<String>,
    pub steps_repeated: Option<u64>,
    pub ran_minutes: Option<i64>,
    pub gpu_watts: Option<GpuWatts>,
    pub test: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct GpuWatts {
    pub from: Timestamp,
    pub each_minute: Vec<Option<f64>>,
}

impl Day {
    fn empty(day: Date, result: Outcome) -> Self {
        Self {
            day,
            call: None,
            result,
            opens: None,
            closes: None,
            asked: None,
            gone: None,
            back: None,
            killed: false,
            stopped_at_step: None,
            fingerprint: None,
            resumed_at_step: None,
            resumed_fingerprint: None,
            steps_repeated: None,
            ran_minutes: None,
            gpu_watts: None,
            test: false,
        }
    }
}

#[derive(Debug)]
pub struct Sources<'a> {
    /// The agent's state folder.
    pub state_dir: &'a Path,
    /// Where the job says at which step it saved and resumed.
    pub places: &'a Path,
    pub site: Site,
    /// The calls were made up for a test.
    pub test: bool,
}

/// Adds a line for every finished day since the last one, and returns how many. Old lines stay.
pub fn update(sources: &Sources, days: &Path, now: Timestamp) -> Result<usize> {
    let reported: Vec<Day> = read_lines(days)?;
    ensure!(reported.is_sorted_by(|a, b| a.day < b.day), "{} is out of order", days.display());
    let new = finished_days(sources, reported.last().map(|day| day.day), now)?;
    let mut lines = Vec::new();
    for day in &new {
        serde_json::to_writer(&mut lines, day)?;
        lines.push(b'\n');
    }
    let mut file = OpenOptions::new().create(true).append(true).open(days)?;
    file.write_all(&lines)?;
    file.sync_data()?;
    Ok(new.len())
}

fn finished_days(sources: &Sources, after: Option<Date>, now: Timestamp) -> Result<Vec<Day>> {
    let history = History::read(sources)?;
    let Some(first) = history.first else { return Ok(Vec::new()) };
    let mut days = Vec::new();
    let mut previous: Option<Date> = None;
    for (number, call) in read_calls(sources)? {
        if call.window.opens < first {
            continue;
        }
        if now.duration_since(call.window.closes) < Window::MARGIN {
            break;
        }
        if let Some(previous) = previous {
            let missing = previous.series(jiff::ToSpan::days(1)).skip(1);
            let missing = missing.take_while(|day| *day < call.day);
            days.extend(missing.map(|day| Day::empty(day, Outcome::NoCall)));
        }
        previous = Some(call.day);
        days.push(Day { call: Some(number), ..history.day(&call) });
    }
    days.retain(|day| after.is_none_or(|after| day.day > after));
    if sources.test {
        for day in &mut days {
            day.call = None;
            day.test = true;
        }
    }
    Ok(days)
}

fn read_calls(sources: &Sources) -> Result<Vec<(u64, Decision)>> {
    let mut calls = Vec::new();
    let log = File::open(sources.state_dir.join("calls.jsonl")).context("no calls yet")?;
    LedgerReader::default().read_each(BufReader::new(log), None, |number, call| {
        calls.push((number, decide(call, sources.site)?));
        Ok(())
    })?;
    Ok(calls)
}

#[derive(Debug, Clone, Copy)]
struct Span {
    from: Timestamp,
    to: Timestamp,
}

impl Span {
    fn overlap(self, other: Self) -> SignedDuration {
        self.to.min(other.to).duration_since(self.from.max(other.from)).max(SignedDuration::ZERO)
    }

    fn contains(self, time: Timestamp) -> bool {
        self.from <= time && time <= self.to
    }
}

fn total(spans: impl Iterator<Item = Span>, within: Span) -> SignedDuration {
    spans.fold(SignedDuration::ZERO, |sum, span| sum.saturating_add(span.overlap(within)))
}

#[derive(Deserialize)]
struct Line {
    at: Timestamp,
    #[serde(flatten)]
    event: Logged,
}

#[derive(Deserialize)]
#[serde(tag = "event", rename_all = "snake_case")]
enum Logged {
    Started,
    PauseRequested,
    Stopped {
        saved: bool,
    },
    Crashed,
    Finished,
    Awake {
        since: Timestamp,
        until: Timestamp,
        gpu_watts: Option<f64>,
    },
    #[serde(other)]
    Other,
}

#[derive(Deserialize)]
struct Place {
    at: Timestamp,
    #[serde(flatten)]
    moment: Moment,
}

#[derive(Deserialize)]
#[serde(tag = "event", rename_all = "snake_case")]
enum Moment {
    Saved { step: u64, sha256: String },
    Resumed { step: u64, sha256: String, repeated: u64 },
}

#[derive(Default)]
struct History {
    first: Option<Timestamp>,
    asked: Vec<Timestamp>,
    started: Vec<Timestamp>,
    /// When the job left after being asked, and whether it had saved.
    stopped: Vec<(Timestamp, bool)>,
    running: Vec<Span>,
    awake: Vec<(Span, Option<f64>)>,
    places: Vec<Place>,
}

impl History {
    fn read(sources: &Sources) -> Result<Self> {
        let mut history = Self { places: read_lines(sources.places)?, ..Self::default() };
        for place in &history.places {
            let (Moment::Saved { sha256, .. } | Moment::Resumed { sha256, .. }) = &place.moment;
            ensure!(is_fingerprint(sha256), "{} is damaged", sources.places.display());
        }
        let lines: Vec<Line> = read_lines(&sources.state_dir.join("events.jsonl"))?;
        history.first = lines.first().map(|line| line.at);
        let mut running_since = None;
        for Line { at, event } in lines {
            match event {
                Logged::Started => {
                    // The agent died without saying so if the last run never ended.
                    history.end_run(running_since.replace(at), None);
                    history.started.push(at);
                }
                Logged::PauseRequested => history.asked.push(at),
                Logged::Stopped { saved } => {
                    history.stopped.push((at, saved));
                    history.end_run(running_since.take(), Some(at));
                }
                Logged::Crashed | Logged::Finished => {
                    history.end_run(running_since.take(), Some(at));
                }
                Logged::Awake { since, until, gpu_watts } => {
                    history.awake.push((Span { from: since, to: until }, gpu_watts));
                }
                Logged::Other => {}
            }
        }
        history.end_run(running_since, None);
        Ok(history)
    }

    fn end_run(&mut self, since: Option<Timestamp>, ended: Option<Timestamp>) {
        let last_seen = self.awake.last().map(|(span, _)| span.to);
        if let Some(from) = since {
            let to = ended.or(last_seen).unwrap_or(from).max(from);
            self.running.push(Span { from, to });
        }
    }

    fn day(&self, call: &Decision) -> Day {
        let Window { opens, closes } = call.window;
        let window = Span { from: opens, to: closes };
        let length = closes.duration_since(opens);
        let awake = total(self.awake.iter().map(|(span, _)| *span), window);
        let was_awake = length.saturating_sub(awake) <= LONGEST_GAP;
        let Some(pause) = call.pause() else {
            let result = if was_awake { Outcome::KeptRunning } else { Outcome::MacOff };
            return Day::empty(call.day, result);
        };
        let ran = total(self.running.iter().copied(), window);
        let result = if ran > GRACE {
            let right_through = length.saturating_sub(ran) <= GRACE;
            if right_through { Outcome::Missed } else { Outcome::Late }
        } else if was_awake {
            Outcome::Paused
        } else {
            Outcome::MacOff
        };
        let day = Day {
            opens: Some(opens),
            closes: Some(closes),
            ran_minutes: Some(if ran > GRACE { whole_minutes(ran) } else { 0 }),
            gpu_watts: self.gpu_watts(pause),
            ..Day::empty(call.day, result)
        };
        self.with_stop_and_return(day, pause)
    }

    fn with_stop_and_return(&self, day: Day, pause: Window) -> Day {
        let ends = pause.closes.saturating_add(Window::MARGIN).unwrap_or(pause.closes);
        let asking = pause.opens.saturating_sub(EARLIEST_ASK).unwrap_or(pause.opens);
        let asking = Span { from: asking, to: pause.closes };
        let returning = Span { from: pause.closes, to: ends };

        let asked = self.asked.iter().copied().find(|at| asking.contains(*at));
        let back = self.started.iter().copied().find(|at| returning.contains(*at));
        let stop = asked.and_then(|asked| {
            let leaving = Span { from: asked, to: back.unwrap_or(ends) };
            self.stopped.iter().copied().find(|(at, _)| leaving.contains(*at))
        });
        let gone = stop.map(|(at, _)| at);
        let mut day =
            Day { asked, gone, back, killed: stop.is_some_and(|(_, saved)| !saved), ..day };
        if let (Some(asked), Some((gone, true))) = (asked, stop) {
            let stopping = Span { from: asked, to: gone };
            let saved = self.places.iter().rev().filter(|place| stopping.contains(place.at));
            let mut saved = saved.filter_map(|place| match &place.moment {
                Moment::Saved { step, sha256 } => Some((*step, sha256.clone())),
                Moment::Resumed { .. } => None,
            });
            (day.stopped_at_step, day.fingerprint) = saved.next().unzip();
        }
        if let Some(from) = back {
            let after =
                self.places.iter().filter(|place| Span { from, to: ends }.contains(place.at));
            let resumed = after.filter_map(|place| match &place.moment {
                Moment::Resumed { step, sha256, repeated } => Some((*step, sha256, *repeated)),
                Moment::Saved { .. } => None,
            });
            if let Some((step, sha256, repeated)) = resumed.into_iter().next() {
                day.resumed_at_step = Some(step);
                day.resumed_fingerprint = Some(sha256.clone());
                day.steps_repeated = Some(repeated);
            }
        }
        day
    }

    /// Nothing outside the pause and its margins, because that would show when someone is at home.
    fn gpu_watts(&self, pause: Window) -> Option<GpuWatts> {
        let from = pause.opens.checked_sub(Window::MARGIN).ok()?;
        let ends = pause.closes.checked_add(Window::MARGIN).ok()?;
        let whole = Span { from, to: ends };
        let measured = self.awake.iter().filter_map(|(span, watts)| Some((*span, (*watts)?)));
        let measured: Vec<_> =
            measured.filter(|(span, _)| !span.overlap(whole).is_zero()).collect();
        let mut each_minute = Vec::new();
        let mut minute = Span { from, to: from.checked_add(MINUTE).ok()? };
        while minute.from < ends {
            each_minute.push(average_watts(&measured, minute));
            minute = Span { from: minute.to, to: minute.to.checked_add(MINUTE).ok()? };
        }
        each_minute.iter().any(Option::is_some).then_some(GpuWatts { from, each_minute })
    }
}

fn average_watts(measured: &[(Span, f64)], minute: Span) -> Option<f64> {
    let (mut seconds, mut joules) = (0.0, 0.0);
    for (span, watts) in measured {
        let shared = span.overlap(minute).as_secs_f64();
        seconds += shared;
        joules += shared * watts;
    }
    (seconds >= LEAST_MEASURED_SECONDS).then(|| (joules / seconds * 10.0).round() / 10.0)
}

fn whole_minutes(time: SignedDuration) -> i64 {
    let rest = i64::from(time.subsec_nanos() > 0 || time.as_secs().rem_euclid(60) > 0);
    time.as_mins().saturating_add(rest)
}

fn is_fingerprint(text: &str) -> bool {
    text.len() == 64 && text.bytes().all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))
}

/// Skips a last line that is still being written. A missing file is an empty one.
fn read_lines<T: DeserializeOwned>(path: &Path) -> Result<Vec<T>> {
    let mut input = match File::open(path) {
        Ok(file) => BufReader::new(file),
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(error).with_context(|| format!("cannot open {}", path.display())),
    };
    let (mut lines, mut line) = (Vec::new(), Vec::new());
    while input.by_ref().take(MAX_LINE_BYTES).read_until(b'\n', &mut line)? > 0 {
        if !line.ends_with(b"\n") {
            let at_end = input.fill_buf()?.is_empty();
            ensure!(at_end, "{} has a line over {MAX_LINE_BYTES} bytes", path.display());
            break;
        }
        let number = lines.len().saturating_add(1);
        let parsed = serde_json::from_slice(&line);
        lines.push(parsed.with_context(|| format!("{} line {number}", path.display()))?);
        line.clear();
    }
    Ok(lines)
}
