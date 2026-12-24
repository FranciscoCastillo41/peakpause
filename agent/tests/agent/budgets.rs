//! What the agent may use while it waits. A budget is raised only with a reason in the pull request.

use crate::calls::{call_log, from_now};
use allocation_counter::{AllocationInfo, measure};
use jiff::{SignedDuration, Timestamp};
use peakpause_agent::call::Window;
use peakpause_agent::events::{Event, EventLog};
use peakpause_agent::ledger::LedgerReader;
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
    let seen = Situation { now, pause, exit: None, calls_checked: true, shutdown: false };
    let mut supervisor = Supervisor::new(now, SignedDuration::from_secs(1));
    let awake = Event::Awake {
        since: now,
        until: from_now(300),
        state: "running",
        system_watts: Some(41.25),
        gpu_watts: Some(30.0),
    };
    let used = measure(|| {
        for _ in 0..100 {
            let _action = supervisor.step(&seen);
            let _quiet = supervisor.quiet_for(&seen);
            log.write(now, &awake).unwrap();
        }
    });
    assert_no_allocations("deciding and logging", &used);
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
