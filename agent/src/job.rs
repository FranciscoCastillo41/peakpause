//! The process being paused.

use std::fs::{self, File, TryLockError};
use std::io::Read;
use std::os::unix::process::{CommandExt, ExitStatusExt};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, ExitStatus, Stdio};

use anyhow::{Context, Result, ensure};
use nix::errno::Errno;
use nix::sys::signal::{Signal, killpg};
use nix::unistd::Pid;

use crate::supervisor::Exit;

/// How a job says "saved, not finished". It is `EX_TEMPFAIL`, "try again later", in sysexits.h.
pub const EXIT_SAVED: i32 = 75;

/// The job holds a lock on this file for as long as it lives, whatever happens to the agent.
const LOCK: &str = "job.lock";
const GROUP: &str = "job.pid";
const MAX_GROUP_BYTES: u64 = 16;

#[derive(Debug)]
pub struct Job {
    command: Command,
    alive: Option<Alive>,
    lock: PathBuf,
    group: PathBuf,
}

#[derive(Debug)]
enum Alive {
    Child(Child),
    /// The process group of a job that an earlier agent left behind.
    Leftover(Pid),
}

impl Job {
    /// Finds the job of an earlier agent that was killed, if it is still there.
    pub fn open(program: &str, arguments: &[String], directory: &Path) -> Result<Self> {
        let mut command = Command::new(program);
        // Its own process group, so that Ctrl-C reaches the job only through the agent.
        command.args(arguments).process_group(0);
        let (lock, group) = (directory.join(LOCK), directory.join(GROUP));
        File::create(&lock)?;
        let alive = if take_lock(&lock)?.is_some() {
            None
        } else {
            let known = read_group(&group).context("a job from before runs, and can't be found")?;
            Some(Alive::Leftover(known))
        };
        Ok(Self { command, alive, lock, group })
    }

    pub fn start(&mut self) -> Result<()> {
        // The number of an earlier job must not be taken for this one's.
        fs::write(&self.group, "")?;
        // As its input, which is empty, the job inherits the lock without knowing about it. Something
        // that the last job left in the background can still hold it, and then this one goes without.
        let input = take_lock(&self.lock)?.map_or_else(Stdio::null, Stdio::from);
        let child = self.command.stdin(input).spawn();
        // The agent's own hold on the lock would outlive the job.
        self.command.stdin(Stdio::null());
        let child = child.with_context(|| format!("cannot start {:?}", self.command))?;
        let group = child.id().to_string();
        self.alive = Some(Alive::Child(child));
        Ok(fs::write(&self.group, group)?)
    }

    /// Reports each exit once.
    pub fn take_exit(&mut self) -> Result<Option<Exit>> {
        let exit = match &mut self.alive {
            None => None,
            Some(Alive::Child(child)) => child.try_wait()?.map(describe),
            Some(Alive::Leftover(group)) => is_gone(&self.lock, *group)?.then_some(Exit::Unseen),
        };
        if exit.is_some() {
            self.alive = None;
        }
        Ok(exit)
    }

    pub fn ask_to_stop(&mut self) -> Result<()> {
        self.signal(Signal::SIGTERM)
    }

    pub fn kill(&mut self) -> Result<()> {
        self.signal(Signal::SIGKILL)
    }

    #[must_use]
    pub fn is_alive(&self) -> bool {
        self.alive.is_some()
    }

    #[must_use]
    pub fn is_leftover(&self) -> bool {
        matches!(self.alive, Some(Alive::Leftover(_)))
    }

    fn signal(&mut self, signal: Signal) -> Result<()> {
        let sent = match &mut self.alive {
            None => return Ok(()),
            Some(Alive::Child(child)) => {
                let sent = killpg(Pid::from_raw(child.id().try_into()?), signal);
                // It exited a moment ago, which the next look will report.
                if sent.is_err() && child.try_wait()?.is_some() { Ok(()) } else { sent }
            }
            Some(Alive::Leftover(group)) => {
                let sent = killpg(*group, signal);
                if sent.is_err() && is_gone(&self.lock, *group)? { Ok(()) } else { sent }
            }
        };
        sent.with_context(|| format!("cannot send {signal} to the job"))
    }
}

/// Nothing while a job holds it.
fn take_lock(path: &Path) -> Result<Option<File>> {
    let file = File::open(path)?;
    match file.try_lock() {
        Ok(()) => Ok(Some(file)),
        Err(TryLockError::WouldBlock) => Ok(None),
        Err(TryLockError::Error(error)) => Err(error.into()),
    }
}

fn is_gone(lock: &Path, group: Pid) -> Result<bool> {
    Ok(take_lock(lock)?.is_some() || killpg(group, None) == Err(Errno::ESRCH))
}

fn read_group(path: &Path) -> Result<Pid> {
    let mut number = String::new();
    File::open(path)?.take(MAX_GROUP_BYTES).read_to_string(&mut number)?;
    let number: i32 = number.parse()?;
    // To kill(2), groups 0 and 1 and anything below mean far more than one job.
    ensure!(number > 1, "{number} is not the number of a job");
    Ok(Pid::from_raw(number))
}

fn describe(status: ExitStatus) -> Exit {
    match status.code() {
        Some(0) => Exit::Finished,
        Some(EXIT_SAVED) => Exit::Saved,
        code => Exit::Failed { code, signal: status.signal() },
    }
}
