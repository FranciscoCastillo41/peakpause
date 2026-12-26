use std::fs::File;
use std::io::{BufReader, Write, stdout};
use std::path::PathBuf;

use anyhow::{Context, Result};
use clap::Parser;
use peakpause_agent::replay::replay;

/// Runs the price rule over past prices, next to the evening calls, and prints one JSON line for each
/// zone, site and year.
#[derive(Parser)]
#[command(version)]
struct Options {
    /// The table that `peakcall prices` writes
    quarter_hours: PathBuf,
}

fn main() -> Result<()> {
    let path = Options::parse().quarter_hours;
    let table = File::open(&path).with_context(|| format!("can't open {}", path.display()))?;
    let mut out = stdout().lock();
    for result in replay(BufReader::new(table))? {
        serde_json::to_writer(&mut out, &result)?;
        out.write_all(b"\n")?;
    }
    Ok(())
}
