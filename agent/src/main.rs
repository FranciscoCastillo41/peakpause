use std::fs;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result, ensure};
use clap::{Args, Parser};
use jiff::SignedDuration;
use peakpause_agent::agent::{Agent, Sources};
use peakpause_agent::call::Site;
use peakpause_agent::ercot::Zone;
use peakpause_agent::events::{EventLog, past_advice};
use peakpause_agent::feed::Feed;
use peakpause_agent::job::Job;
use peakpause_agent::price::{Cents, Limits, Price};
use peakpause_agent::price_watch::{PriceSettings, PriceWatch};

const CALLS: &str =
    "https://raw.githubusercontent.com/FranciscoCastillo41/peakpause/main/ledger/calls.jsonl";
const PRICES: &str = "https://www.ercot.com/content/cdr/html/hb_lz.html";
const EVENTS: &str = "events.jsonl";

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
    #[command(flatten)]
    price: Option<PriceOptions>,
    /// The job and its arguments, after --
    #[arg(last = true, required = true)]
    command: Vec<String>,
}

/// The price rule, off unless these are given. The first five go together
#[derive(Args)]
#[group(requires_all = ["zone", "earns", "restart_cost", "longest_pause", "pauses_a_day"])]
struct PriceOptions {
    /// Follow ERCOT's price in this zone, and log what the price rule says
    #[arg(long, required = false)]
    zone: Zone,
    /// Dollars the site earns from each `MWh`. Above this price, running loses money
    #[arg(long, required = false)]
    earns: Price,
    /// Dollars one stop and restart loses, for each MW
    #[arg(long, required = false, value_parser = restart_cost)]
    restart_cost: Cents,
    /// Longest pause for a high price, in minutes
    #[arg(long, required = false, value_parser = clap::value_parser!(u32).range(1..=1440))]
    longest_pause: u32,
    /// Most pauses for a high price in any 24 hours
    #[arg(long, required = false)]
    pauses_a_day: u8,
    /// Let the price rule stop the job. Without this it only gives advice
    #[arg(long)]
    pause_on_price: bool,
    /// Where ERCOT publishes the price
    #[arg(long, default_value = PRICES)]
    prices: String,
}

impl PriceOptions {
    fn watch(&self, state_dir: &Path) -> Result<PriceWatch> {
        let limits = Limits {
            earns: self.earns,
            restart_cost: self.restart_cost,
            longest_pause: SignedDuration::from_mins(self.longest_pause.into()),
            pauses_a_day: self.pauses_a_day,
        };
        let settings = PriceSettings { zone: self.zone, limits, may_pause: self.pause_on_price };
        let history = past_advice(&state_dir.join(EVENTS))?;
        Ok(PriceWatch::new(&self.prices, settings, state_dir, &history))
    }
}

fn restart_cost(text: &str) -> Result<Cents> {
    let cost: Price = text.parse()?;
    ensure!(cost.cents() >= 0, "a restart can't earn money");
    Ok(Cents(cost.cents()))
}

fn main() -> Result<()> {
    let options = Options::parse();
    let (program, arguments) = options.command.split_first().context("no job given")?;
    fs::create_dir_all(&options.state_dir)?;
    let log = EventLog::open(&options.state_dir.join(EVENTS))?;
    let calls = Feed::open(&options.calls, options.site, &options.state_dir)?;
    let prices = options.price.map(|price| price.watch(&options.state_dir)).transpose()?;
    let job = Job::open(program, arguments, &options.state_dir)?;
    let time_to_save = SignedDuration::from_secs(options.time_to_save.into());
    Agent::new(Sources { calls, prices }, job, log, time_to_save)?.run()
}
