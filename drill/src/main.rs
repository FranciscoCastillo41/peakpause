//! Runs hundreds of agents, breaks them on purpose, and scores what survives.

mod board;
mod faketime;
mod job;
mod referee;
mod schedule;
mod score;
mod site;
mod verdict;
mod web;

use std::env;
use std::fs;
use std::path::PathBuf;
use std::thread::{available_parallelism, sleep};
use std::time::Duration;

use anyhow::{Context, Result, ensure};
use clap::{Parser, Subcommand};
use jiff::Timestamp;

use crate::referee::Referee;
use crate::schedule::{Failure, Plan};
use crate::score::{Run, Scored};
use crate::site::{SLOW_CLOCK, Setup, Site};
use crate::web::{Line, Server};

const LOOK_EVERY: Duration = Duration::from_millis(100);
const REPORT_EVERY: i64 = 300;

#[derive(Parser)]
#[command(version, about)]
struct Options {
    #[command(subcommand)]
    command: Task,
}

#[derive(Subcommand)]
enum Task {
    /// Runs the test, which takes about 90 minutes however many sites there are
    Run(RunOptions),
    /// Prints a table with a column for each score
    Table { scores: Vec<PathBuf> },
    /// The stand-in job, started by the agents
    #[command(hide = true)]
    Job {
        #[arg(long)]
        socket: PathBuf,
        #[arg(long)]
        site: usize,
        #[arg(long)]
        save_seconds: u64,
    },
}

#[derive(clap::Args)]
struct RunOptions {
    /// The agent to test, as built by cargo
    #[arg(long)]
    agent: PathBuf,
    /// The commit it was built from
    #[arg(long)]
    commit: String,
    /// Sites for each of the eight failures, and as many that are left alone
    #[arg(long, default_value_t = 100)]
    sites_each: u64,
    /// Decides every random moment
    #[arg(long)]
    seed: u64,
    /// An empty folder for the files of the sites
    #[arg(long)]
    work: PathBuf,
    /// Where to write the score
    #[arg(long)]
    out: PathBuf,
}

fn main() -> Result<()> {
    match Options::parse().command {
        Task::Run(options) => run(&options),
        Task::Job { socket, site, save_seconds } => job::run(&socket, site, save_seconds),
        Task::Table { scores } => {
            let scores: Vec<_> =
                scores.iter().map(|path| score::read(path)).collect::<Result<_>>()?;
            print!("{}", score::table(&scores)?);
            Ok(())
        }
    }
}

fn run(options: &RunOptions) -> Result<()> {
    let setup = prepare(options)?;
    let referee =
        Referee::listen(&setup.socket, Failure::ALL.len() * usize::try_from(options.sites_each)?)?;
    let run = Run {
        started: Timestamp::now(),
        agent: options.commit.clone(),
        seed: options.seed,
        sites_each: options.sites_each,
        machine: format!(
            "{} {}, {} cores",
            env::consts::OS,
            env::consts::ARCH,
            available_parallelism()?
        ),
    };
    let mut servers = Vec::new();
    let mut sites = Vec::new();
    for failure in Failure::ALL {
        let server = Server::start(&setup.work.join("web"))?;
        for index in 0..options.sites_each {
            let number = sites.len();
            let line = Line::open(&server, &setup.work.join("web"), number)?;
            let plan = Plan::new(failure, index, options.seed);
            sites.push((failure, Site::new(number, plan, line, &setup)?));
        }
        servers.push(server);
    }
    let scored = watch(sites, &setup, &referee)?;
    for server in &mut servers {
        ensure!(server.is_up()?, "a web server stopped during the test");
    }
    score::write(&options.out, &run, &scored)
}

fn prepare(options: &RunOptions) -> Result<Setup> {
    for folder in ["web", "sites"] {
        fs::create_dir_all(options.work.join(folder))?;
    }
    let work = options.work.canonicalize()?;
    web::make_certificate(&work.join("web"))?;
    let behind = faketime::seconds_behind(SLOW_CLOCK)?;
    ensure!((299..=301).contains(&behind), "the slow clock is {behind} seconds behind");
    let agent = options.agent.canonicalize().context("there is no agent to test")?;
    Ok(Setup { agent, job: env::current_exe()?, socket: work.join("referee"), work })
}

fn watch(mut sites: Vec<(Failure, Site)>, setup: &Setup, referee: &Referee) -> Result<Vec<Scored>> {
    let mut scored: Vec<Option<Scored>> = sites.iter().map(|_| None).collect();
    let mut last_report = 0;
    while scored.iter().any(Option::is_none) {
        for (number, (failure, site)) in sites.iter_mut().enumerate() {
            if scored[number].is_some() {
                continue;
            }
            let now = Timestamp::now();
            site.advance(now, setup, referee)?;
            if site.is_over(now) {
                let verdict = site.close(referee)?.judge();
                scored[number] = Some(Scored { failure: failure.number(), site: number, verdict });
            }
        }
        let minute = Timestamp::now().as_second() / REPORT_EVERY;
        if minute != last_report {
            last_report = minute;
            let done = scored.iter().flatten().count();
            eprintln!("{} {done} of {} sites done", Timestamp::now(), sites.len());
        }
        sleep(LOOK_EVERY);
    }
    Ok(scored.into_iter().flatten().collect())
}
