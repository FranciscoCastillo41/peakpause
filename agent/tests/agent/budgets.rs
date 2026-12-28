//! What the agent may use while it waits. A budget is raised only with a reason in the pull request.

use crate::calls::{call_log, from_now};
use allocation_counter::{AllocationInfo, measure};
use jiff::{SignedDuration, Timestamp};
use peakpause_agent::call::Window;
use peakpause_agent::ercot::{Zone, read_page};
use peakpause_agent::events::{Event, EventLog};
use peakpause_agent::ledger::LedgerReader;
use peakpause_agent::price::{Cents, Limits, Price, PriceRule, Reading};
use peakpause_agent::supervisor::{Situation, Supervisor};
use tempfile::TempDir;

fn assert_no_allocations(what: &str, used: &AllocationInfo) {
    assert_eq!(used.count_total, 0, "{what}: {used:?}");
}

#[test]
fn checking_ten_years_of_calls_allocates_nothing() {
    let log = call_log(3650, from_now(0));
    let mut reader = LedgerReader::default();
    let tip = reader.read(log.as_bytes(), None).unwrap();
    let used = measure(|| {
        reader.read(log.as_bytes(), tip).unwrap();
    });
    assert_no_allocations("checking", &used);
}

#[test]
fn deciding_and_logging_allocate_nothing() {
    let folder = TempDir::new().unwrap();
    let mut log = EventLog::open(&folder.path().join("events.jsonl")).unwrap();
    let now = Timestamp::now();
    let pause = Some(Window { opens: from_now(60), closes: from_now(3600) });
    let seen = Situation {
        now,
        pause,
        exit: None,
        price_too_high: false,
        all_checked: true,
        shutdown: false,
    };
    let mut supervisor = Supervisor::new(now, SignedDuration::from_secs(1), false);
    let power =
        Event::Power { state: "running", seconds: 300.0, system_watts: 41.25, gpu_watts: 30.0 };
    let used = measure(|| {
        for _ in 0..100 {
            let _action = supervisor.step(&seen);
            let _quiet = supervisor.quiet_for(&seen);
            log.write(now, &power).unwrap();
        }
    });
    assert_no_allocations("deciding and logging", &used);
}

#[test]
fn reading_and_logging_a_price_allocates_nothing() {
    let folder = TempDir::new().unwrap();
    let mut log = EventLog::open(&folder.path().join("events.jsonl")).unwrap();
    let page = include_str!("../../../prices/tests/prices.html");
    let used = measure(|| {
        let Reading { at, price } = read_page(page, Zone::West).unwrap();
        let advice = Event::PriceAdvice { off: true, price: Some(price), priced_at: Some(at) };
        log.write(at, &advice).unwrap();
    });
    assert_no_allocations("reading and logging a price", &used);
}

#[test]
fn deciding_on_a_price_allocates_nothing() {
    let earns = Price::from_cents(10_000);
    let longest_pause = SignedDuration::from_mins(10);
    let mut rule = PriceRule::new(Limits {
        earns,
        restart_cost: Cents(1_000),
        longest_pause,
        pauses_a_day: 3,
    });
    let used = measure(|| {
        for run in 0..2_000 {
            let at = Timestamp::from_second(run * 300).unwrap();
            let price = Price::from_cents(run % 5 * 5_000);
            let _off = rule.is_off(at, Some(Reading { at, price }));
        }
    });
    assert_no_allocations("deciding on a price", &used);
}

#[cfg(target_os = "linux")]
#[test]
fn a_waiting_agent_sleeps_and_stays_small() {
    use std::fs;
    use std::process::Command;
    use std::thread::sleep;
    use std::time::Duration;

    const MOST_MEMORY_KB: u64 = 8 * 1024;
    const MOST_WAKEUPS: u64 = 1;

    let folder = TempDir::new().unwrap();
    let mut agent = Command::new(env!("CARGO_BIN_EXE_peakpause-agent"))
        .args(["--site", "middle", "--calls", "file:///nothing", "--state-dir"])
        .arg(folder.path())
        .args(["--zone", "west", "--earns", "100", "--restart-cost", "25", "--longest-pause", "60"])
        .args(["--pauses-a-day", "3", "--pause-on-price", "--prices", "file:///nothing"])
        .args(["--", "sleep", "60"])
        .spawn()
        .unwrap();
    let read = |field: &str| -> u64 {
        let status = fs::read_to_string(format!("/proc/{}/status", agent.id())).unwrap();
        let line = status.lines().find(|line| line.starts_with(field)).unwrap();
        line.split_whitespace().nth(1).unwrap().parse().unwrap()
    };
    sleep(Duration::from_secs(1));
    let before = read("voluntary_ctxt_switches");
    sleep(Duration::from_secs(5));
    let wakeups = read("voluntary_ctxt_switches").abs_diff(before);
    let memory = read("VmHWM");
    nix::sys::signal::kill(
        nix::unistd::Pid::from_raw(agent.id().cast_signed()),
        nix::sys::signal::Signal::SIGTERM,
    )
    .unwrap();
    agent.wait().unwrap();
    assert!(wakeups <= MOST_WAKEUPS, "woke up {wakeups} times in 5 seconds");
    assert!(memory <= MOST_MEMORY_KB, "used {memory} kB");
}
