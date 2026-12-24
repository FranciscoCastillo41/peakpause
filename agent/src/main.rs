use std::fs;
use std::path::PathBuf;

use anyhow::{Context, Result};
use clap::Parser;
use jiff::SignedDuration;
use peakpause_agent::agent::Agent;
use peakpause_agent::call::Site;
use peakpause_agent::events::EventLog;
use peakpause_agent::feed::Feed;
use peakpause_agent::job::Job;

const CALLS: &str =
    "https://raw.githubusercontent.com/FranciscoCastillo41/peakpause/main/ledger/calls.jsonl";

/// Runs a job, and stops it for the hours of the evening call.
///
/// The job gets SIGTERM, saves its place and exits with code 75. The same command must continue it.
#[derive(Parser)]
#[command(version)]
struct Options {
    /// Whose call to follow, by what a pause costs the site
    #[arg(long)]
    site: Site,
    /// Folder for the event log and the last good copy of the calls
    #[arg(long)]
    state_dir: PathBuf,
    /// Seconds the job may take to save. It is asked this long before the window opens
    #[arg(long, default_value_t = 120, value_parser = clap::value_parser!(u32).range(1..=3600))]
    time_to_save: u32,
    /// Where the call log is published
    #[arg(long, default_value = CALLS)]
    calls: String,
    /// The job and its arguments, after --
    #[arg(last = true, required = true)]
    command: Vec<String>,
}

fn main() -> Result<()> {
    let options = Options::parse();
    let (program, arguments) = options.command.split_first().context("no job given")?;
    fs::create_dir_all(&options.state_dir)?;
    let log = EventLog::open(&options.state_dir.join("events.jsonl"))?;
    let feed = Feed::open(&options.calls, options.site, &options.state_dir)?;
    let time_to_save = SignedDuration::from_secs(options.time_to_save.into());
    Agent::new(feed, Job::new(program, arguments), log, time_to_save)?.run()
}
