use std::path::PathBuf;

use anyhow::Result;
use clap::Parser;
use jiff::Timestamp;
use peakpause_agent::call::Site;
use peakpause_agent::report::{Sources, update};

/// Adds one public line for each finished day to a file. It sends nothing anywhere.
///
/// A day is finished two hours after its window closed.
#[derive(Parser)]
#[command(version)]
struct Options {
    /// The site the agent follows
    #[arg(long)]
    site: Site,
    /// The agent's state folder
    #[arg(long)]
    state_dir: PathBuf,
    /// The job's log of saved and resumed steps
    #[arg(long)]
    places: PathBuf,
    /// The public file to add to
    #[arg(long)]
    days: PathBuf,
    /// Mark the days as a test, for calls that were made up
    #[arg(long)]
    test: bool,
}

fn main() -> Result<()> {
    let options = Options::parse();
    let sources = Sources {
        state_dir: &options.state_dir,
        places: &options.places,
        site: options.site,
        test: options.test,
    };
    let added = update(&sources, &options.days, Timestamp::now())?;
    eprintln!("added {added} days to {}", options.days.display());
    Ok(())
}
