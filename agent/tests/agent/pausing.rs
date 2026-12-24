//! The built program with real processes, signals and files.

use std::fs;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::thread::sleep;
use std::time::{Duration, Instant};

use crate::calls::{from_now, write_call};
use nix::sys::signal::{Signal, kill};
use nix::unistd::Pid;
use serde_json::Value;
use tempfile::TempDir;

const SAVES: &str = "trap 'exit 75' TERM; while :; do sleep 0.05; done";
const IGNORES: &str = "trap '' TERM; while :; do sleep 0.05; done";

struct Running {
    folder: TempDir,
    agent: Child,
}

impl Running {
    fn start(folder: TempDir, time_to_save: u32, job: &str) -> Self {
        let agent = command(&folder, time_to_save, job).spawn().unwrap();
        Self { folder, agent }
    }

    fn state_dir(&self) -> PathBuf {
        self.folder.path().join("state")
    }

    fn events(&self) -> Vec<Value> {
        let log = fs::read_to_string(self.state_dir().join("events.jsonl")).unwrap_or_default();
        let whole_lines = log.split_inclusive('\n').filter(|line| line.ends_with('\n'));
        whole_lines.map(|line| serde_json::from_str(line).unwrap()).collect()
    }

    fn names(&self) -> Vec<String> {
        let events = self.events();
        let names = events.iter().map(|event| event["event"].as_str().unwrap().to_owned());
        names.filter(|name| name != "awake").collect()
    }

    fn wait_for(&self, name: &str) -> Value {
        let deadline = Instant::now() + Duration::from_secs(15);
        loop {
            if let Some(event) = self.events().into_iter().find(|event| event["event"] == name) {
                return event;
            }
            assert!(Instant::now() < deadline, "no {name} in {:?}", self.names());
            sleep(Duration::from_millis(20));
        }
    }

    /// The names of all events, once the agent has stopped its job and left.
    fn stop(&mut self) -> Vec<String> {
        kill(Pid::from_raw(self.agent.id().cast_signed()), Signal::SIGTERM).unwrap();
        assert!(self.agent.wait().unwrap().success());
        self.names()
    }
}

/// So that a failing test leaves nothing running.
impl Drop for Running {
    fn drop(&mut self) {
        let _ = kill(Pid::from_raw(self.agent.id().cast_signed()), Signal::SIGTERM);
        let _ = self.agent.wait();
    }
}

fn command(folder: &TempDir, time_to_save: u32, job: &str) -> Command {
    let mut command = Command::new(env!("CARGO_BIN_EXE_peakpause-agent"));
    command
        .args(["--site", "middle", "--time-to-save", &time_to_save.to_string()])
        .arg("--state-dir")
        .arg(folder.path().join("state"))
        .arg("--calls")
        .arg(format!("file://{}", folder.path().join("calls.jsonl").display()))
        .args(["--", "sh", "-c", job])
        .stderr(Stdio::null());
    command
}

fn folder_with_window(opens_in: i64) -> TempDir {
    let folder = TempDir::new().unwrap();
    write_call(&folder.path().join("calls.jsonl"), from_now(opens_in));
    folder
}

fn time(event: &Value, field: &str) -> jiff::Timestamp {
    event[field].as_str().unwrap().parse().unwrap()
}

#[test]
fn the_job_saves_and_leaves_before_the_window_opens() {
    let mut run = Running::start(folder_with_window(4), 2, SAVES);
    let stopped = run.wait_for("stopped");
    assert_eq!((&stopped["saved"], &stopped["killed"]), (&true.into(), &false.into()));
    assert!(time(&stopped, "at") < time(&run.wait_for("call_received"), "opens"));
    let names = run.stop();
    assert_eq!(names, ["call_received", "started", "pause_requested", "stopped"]);
}

#[test]
fn a_job_that_will_not_leave_is_killed_when_the_window_opens() {
    let run = Running::start(folder_with_window(4), 2, IGNORES);
    let stopped = run.wait_for("stopped");
    assert_eq!((&stopped["saved"], &stopped["killed"]), (&false.into(), &true.into()));
    let late = time(&stopped, "at").duration_since(time(&run.wait_for("call_received"), "opens"));
    assert!(late.as_millis() < 1000, "killed {late:?} after the window opened");
}

#[test]
fn a_job_starts_only_once_the_window_has_closed() {
    let run = Running::start(folder_with_window(3 - 3600), 1, SAVES);
    let started = run.wait_for("started");
    assert!(time(&started, "at") >= time(&run.wait_for("call_received"), "closes"));
}

#[test]
fn tomorrows_call_does_not_cut_todays_pause_short() {
    let run = Running::start(folder_with_window(24 * 3600 - 60), 1, SAVES);
    let tomorrow = time(&run.wait_for("call_received"), "opens");
    assert!(tomorrow > from_now(3600));
    sleep(Duration::from_millis(300));
    assert_eq!(run.names(), ["call_received"]);
}

#[test]
fn a_restart_without_a_network_still_obeys_the_last_call() {
    let mut run = Running::start(folder_with_window(-60), 1, SAVES);
    run.wait_for("call_received");
    run.stop();
    fs::remove_file(run.folder.path().join("calls.jsonl")).unwrap();

    run.agent = command(&run.folder, 1, SAVES).spawn().unwrap();
    run.wait_for("calls_refused");
    sleep(Duration::from_millis(300));
    let names = run.stop();
    assert!(!names.contains(&"started".to_owned()), "{names:?}");
}

#[test]
fn a_changed_log_is_refused_and_the_job_keeps_running() {
    let folder = folder_with_window(-60);
    let path = folder.path().join("calls.jsonl");
    let forged =
        fs::read_to_string(&path).unwrap().replace("\"forecast\": true", "\"forecast\": false");
    fs::write(&path, forged).unwrap();
    let mut run = Running::start(folder, 1, SAVES);
    assert_eq!(run.wait_for("calls_refused")["reason"], "entry 1 was changed");
    run.wait_for("started");
    let names = run.stop();
    assert_eq!(names, ["calls_refused", "started", "shutdown_requested", "stopped"]);
}

#[test]
fn a_finished_job_ends_the_agent() {
    let mut run = Running::start(TempDir::new().unwrap(), 1, "exit 0");
    assert!(run.agent.wait().unwrap().success());
    assert_eq!(run.names(), ["calls_refused", "started", "finished"]);
}

#[test]
fn two_agents_cannot_share_a_state_folder() {
    let run = Running::start(TempDir::new().unwrap(), 1, SAVES);
    run.wait_for("started");
    assert!(!command(&run.folder, 1, SAVES).status().unwrap().success());
}
