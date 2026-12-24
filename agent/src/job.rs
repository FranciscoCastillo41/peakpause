//! The process being paused.

use std::os::unix::process::{CommandExt, ExitStatusExt};
use std::process::{Child, Command, ExitStatus, Stdio};

use anyhow::{Context, Result};
use nix::sys::signal::{Signal, killpg};
use nix::unistd::Pid;

use crate::supervisor::Exit;

/// How a job says "saved, not finished". It is `EX_TEMPFAIL`, "try again later", in sysexits.h.
pub const EXIT_SAVED: i32 = 75;

#[derive(Debug)]
pub struct Job {
    command: Command,
    child: Option<Child>,
}

impl Job {
    #[must_use]
    pub fn new(program: &str, arguments: &[String]) -> Self {
        let mut command = Command::new(program);
        // Its own process group, so that Ctrl-C reaches the job only through the agent.
        command.args(arguments).stdin(Stdio::null()).process_group(0);
        Self { command, child: None }
    }

    pub fn start(&mut self) -> Result<()> {
        let child = self.command.spawn();
        self.child = Some(child.with_context(|| format!("cannot start {:?}", self.command))?);
        Ok(())
    }

    /// Reports each exit once.
    pub fn take_exit(&mut self) -> Result<Option<Exit>> {
        let Some(child) = &mut self.child else { return Ok(None) };
        let status = child.try_wait()?;
        if status.is_some() {
            self.child = None;
        }
        Ok(status.map(describe))
    }

    pub fn ask_to_stop(&mut self) -> Result<()> {
        self.signal(Signal::SIGTERM)
    }

    pub fn kill(&mut self) -> Result<()> {
        self.signal(Signal::SIGKILL)
    }

    #[must_use]
    pub fn is_alive(&self) -> bool {
        self.child.is_some()
    }

    fn signal(&mut self, signal: Signal) -> Result<()> {
        let Some(child) = &mut self.child else { return Ok(()) };
        let group = Pid::from_raw(child.id().try_into()?);
        match killpg(group, signal) {
            // It exited a moment ago, which the next look will report.
            Err(_) if child.try_wait()?.is_some() => Ok(()),
            sent => sent.with_context(|| format!("cannot send {signal} to the job")),
        }
    }
}

fn describe(status: ExitStatus) -> Exit {
    match status.code() {
        Some(0) => Exit::Finished,
        Some(EXIT_SAVED) => Exit::Saved,
        code => Exit::Failed { code, signal: status.signal() },
    }
}
