//! The built program with a copy of ERCOT's page, dated now.

use std::fs;
use std::path::Path;
use std::process::Command;
use std::thread::sleep;
use std::time::Duration;

use crate::calls::from_now;
use crate::pausing::{Running, SAVES, command, time};
use nix::sys::signal::{Signal, kill};
use nix::unistd::Pid;
use tempfile::TempDir;

const PAGE: &str = include_str!("../../../prices/tests/prices.html");

fn write_page(folder: &Path, seconds_ago: i64, dollars: &str) {
    let texas = jiff::tz::get!("America/Chicago");
    let time = texas.to_datetime(from_now(-seconds_ago)).strftime("%b %d, %Y %H:%M:%S").to_string();
    let page =
        PAGE.replace("Dec 25, 2026 21:50:16", &time).replace(">9.45<", &format!(">{dollars}<"));
    fs::write(folder.join("prices.html"), page).unwrap();
}

/// Earns $100 from each `MWh`, in the west zone.
fn with_prices(folder: &TempDir, more: &[&str]) -> Command {
    let page = format!("file://{}", folder.path().join("prices.html").display());
    let mut agent = Command::new(env!("CARGO_BIN_EXE_peakpause-agent"));
    agent.args([
        "--zone",
        "west",
        "--earns",
        "100",
        "--pauses-a-day",
        "3",
        "--longest-pause",
        "60",
    ]);
    agent.args(["--prices", &page]).args(more);
    agent.args(command(folder, 1, SAVES).get_args());
    agent
}

fn start(dollars: &str, seconds_ago: i64, more: &[&str]) -> Running {
    let folder = TempDir::new().unwrap();
    write_page(folder.path(), seconds_ago, dollars);
    let agent = with_prices(&folder, more).spawn().unwrap();
    Running { folder, agent }
}

/// The agent looks up at least every 30 seconds. A signal makes it look now.
fn wake(run: &Running) {
    kill(Pid::from_raw(run.agent.id().cast_signed()), Signal::SIGCHLD).unwrap();
}

#[test]
fn a_high_price_pauses_a_running_job_and_the_log_says_why() {
    let mut run = start("5000.00", 60, &["--restart-cost", "2", "--pause-on-price"]);
    run.wait_for("started");
    sleep(Duration::from_secs(3));
    wake(&run);
    let advice = run.wait_for("price_advice");
    assert_eq!((&advice["off"], &advice["price"]), (&true.into(), &"5000.00".into()));
    assert!(time(&advice, "priced_at") < time(&advice, "at"));
    assert_eq!(run.wait_for("pause_requested")["because"], "price");
    assert_eq!(run.wait_for("stopped")["saved"], true);
    let names = run.stop();
    assert_eq!(names, ["calls_refused", "started", "price_advice", "pause_requested", "stopped"]);
}

#[test]
fn without_permission_a_high_price_is_only_advice() {
    let mut run = start("5000.00", 60, &["--restart-cost", "0"]);
    assert_eq!(run.wait_for("price_advice")["off"], true);
    run.wait_for("started");
    sleep(Duration::from_millis(300));
    assert!(!run.stop().contains(&"pause_requested".to_owned()));
}

#[test]
fn a_restarted_agent_stays_paused_until_the_price_is_low() {
    let options = ["--restart-cost", "0", "--pause-on-price"];
    let mut run = start("5000.00", 60, &options);
    run.wait_for("price_advice");
    assert!(!run.stop().contains(&"started".to_owned()));

    run.agent = with_prices(&run.folder, &options).spawn().unwrap();
    sleep(Duration::from_millis(500));
    assert_eq!(run.stop().iter().filter(|name| *name == "price_advice").count(), 1);

    write_page(run.folder.path(), 30, "17.51");
    run.agent = with_prices(&run.folder, &options).spawn().unwrap();
    run.wait_for("started");
    let last = run.events().into_iter().rfind(|event| event["event"] == "price_advice").unwrap();
    assert_eq!((&last["off"], &last["price"]), (&false.into(), &"17.51".into()));
}

#[test]
fn an_old_price_is_refused_and_the_job_runs() {
    let run = start("5000.00", 16 * 60, &["--restart-cost", "0", "--pause-on-price"]);
    let refused = run.wait_for("price_refused");
    assert!(refused["reason"].as_str().unwrap().contains("not the last 15 minutes"));
    run.wait_for("started");
}
