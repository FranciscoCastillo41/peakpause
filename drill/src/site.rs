//! One site: a real agent, its job, and everything that goes wrong there.

use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::os::unix::process::ExitStatusExt;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::Arc;

use anyhow::{Context, Result};
use jiff::{SignedDuration, Timestamp};
use nix::sys::signal::{Signal, kill, killpg};
use nix::unistd::Pid;
use serde::Deserialize;

use crate::board;
use crate::faketime;
use crate::referee::Referee;
use crate::schedule::{Act, Failure, Plan, after};
use crate::verdict::{Evidence, Said};
use crate::web::Line;

pub const SLOW_CLOCK: &str = "-300s";
const RESTART_AFTER: SignedDuration = SignedDuration::from_secs(5);
/// Long enough to see whether the job comes back.
const WATCH_AFTER_PAUSE: u64 = 180;

/// The same for every site.
#[derive(Debug)]
pub struct Setup {
    pub agent: PathBuf,
    pub job: PathBuf,
    pub socket: PathBuf,
    pub work: PathBuf,
}

#[derive(Debug)]
pub struct Site {
    number: usize,
    plan: Plan,
    folder: PathBuf,
    line: Arc<Line>,
    starts: Timestamp,
    opens: Timestamp,
    agent: Option<Child>,
    restart_at: Option<Timestamp>,
    acts_done: usize,
    broken_at: Option<Timestamp>,
    reconnected_at: Option<Timestamp>,
    killed: bool,
    log_read: u64,
    said: Vec<Said>,
}

#[derive(Deserialize)]
struct Logged {
    event: String,
}

impl Site {
    pub fn new(number: usize, plan: Plan, line: Arc<Line>, setup: &Setup) -> Result<Self> {
        let folder = setup.work.join(format!("sites/{number}"));
        fs::create_dir_all(&folder)?;
        let starts = after(Timestamp::now(), plan.starts);
        let opens = Timestamp::from_second(after(starts, plan.opens).as_second())?;
        line.show(board::write(plan.first_board, opens));
        Ok(Self {
            number,
            folder,
            line,
            starts,
            opens,
            agent: None,
            restart_at: Some(starts),
            acts_done: 0,
            broken_at: None,
            reconnected_at: None,
            killed: false,
            log_read: 0,
            said: Vec::new(),
            plan,
        })
    }

    #[must_use]
    pub fn is_over(&self, now: Timestamp) -> bool {
        now >= self.ends()
    }

    fn closes(&self) -> Timestamp {
        after(self.opens, crate::schedule::HOUR)
    }

    fn ends(&self) -> Timestamp {
        after(self.closes(), WATCH_AFTER_PAUSE)
    }

    /// Does what is due. Called ten times a second.
    pub fn advance(&mut self, now: Timestamp, setup: &Setup, referee: &Referee) -> Result<()> {
        self.read_log(now)?;
        if self.is_over(now) {
            return Ok(());
        }
        while let Some(&(_, act)) =
            self.plan.acts.get(self.acts_done).filter(|act| after(self.starts, act.0) <= now)
        {
            self.acts_done += 1;
            self.act(act, now, referee)?;
        }
        if let Some(agent) = &mut self.agent
            && agent.try_wait()?.is_some()
        {
            self.agent = None;
            self.restart_at = Some(now + RESTART_AFTER);
        }
        if self.agent.is_none() && self.restart_at.is_some_and(|due| due <= now) {
            self.restart_at = None;
            self.agent = Some(self.start_agent(setup)?);
        }
        Ok(())
    }

    fn act(&mut self, act: Act, now: Timestamp, referee: &Referee) -> Result<()> {
        if act == Act::Reconnect {
            self.reconnected_at = Some(now);
        } else {
            self.broken_at.get_or_insert(now);
        }
        match act {
            Act::Show(board) => self.line.show(board::write(board, self.opens)),
            Act::Lose(loss) => self.line.set_loss(Some(loss)),
            Act::Reconnect => self.line.set_loss(None),
            Act::KillAgent => self.kill_agent()?,
            Act::LosePower(kept) => {
                self.kill_agent()?;
                self.kill_job(referee);
                self.damage_saved_list(kept)?;
            }
        }
        Ok(())
    }

    fn kill_agent(&mut self) -> Result<()> {
        if let Some(agent) = &mut self.agent {
            agent.kill()?;
            self.killed = agent.wait()?.signal() == Some(Signal::SIGKILL as i32);
        }
        Ok(())
    }

    /// Only a job heard in the last second: an older number may belong to another program by now.
    fn kill_job(&self, referee: &Referee) {
        let recently = Timestamp::now() - SignedDuration::from_secs(1);
        for job in referee.heard(self.number).iter().filter(|job| job.until >= recently) {
            // It may have left by itself a moment ago.
            let _ = killpg(Pid::from_raw(job.pid), Signal::SIGKILL);
        }
    }

    fn damage_saved_list(&self, kept: u64) -> Result<()> {
        let list = File::options().write(true).open(self.folder.join("calls.jsonl"))?;
        let length = list.metadata()?.len();
        Ok(list.set_len((length * kept / 1000).clamp(1, length - 1))?)
    }

    fn start_agent(&self, setup: &Setup) -> Result<Child> {
        let mut agent = Command::new(&setup.agent);
        if self.plan.failure == Failure::SlowClock {
            faketime::shift(&mut agent, SLOW_CLOCK)?;
        }
        for proxy in ["HTTPS_PROXY", "https_proxy", "ALL_PROXY", "all_proxy"] {
            agent.env_remove(proxy);
        }
        let errors =
            File::options().create(true).append(true).open(self.folder.join("errors.txt"))?;
        agent
            .env("CURL_CA_BUNDLE", setup.work.join("web/cert.pem"))
            .args(["--site", "middle", "--calls", &self.line.url, "--state-dir"])
            .arg(&self.folder)
            .arg("--")
            .arg(&setup.job)
            .args(["job", "--site", &self.number.to_string()])
            .args(["--save-seconds", &self.plan.save_seconds.to_string(), "--socket"])
            .arg(&setup.socket)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(errors)
            .spawn()
            .context("cannot start the agent")
    }

    /// Notes when each new line appeared. A line that isn't whole yet waits for the next look.
    fn read_log(&mut self, now: Timestamp) -> Result<()> {
        let path = self.folder.join("events.jsonl");
        if fs::metadata(&path).map_or(0, |log| log.len()) <= self.log_read {
            return Ok(());
        }
        let mut log = File::open(path)?;
        log.seek(SeekFrom::Start(self.log_read))?;
        let mut new = Vec::new();
        log.read_to_end(&mut new)?;
        for line in new.split_inclusive(|&byte| byte == b'\n').filter(|line| line.ends_with(b"\n"))
        {
            self.log_read += line.len() as u64;
            // An agent that is killed while it writes leaves half a line.
            let Ok(line) = serde_json::from_slice::<Logged>(line) else { continue };
            self.said.push(Said { at: now, event: line.event });
        }
        Ok(())
    }

    /// Stops what is left. The site is over, so nothing here counts any more.
    pub fn close(&mut self, referee: &Referee) -> Result<Evidence> {
        let evidence = self.evidence(referee);
        self.kill_job(referee);
        if let Some(agent) = &mut self.agent {
            kill(Pid::from_raw(agent.id().cast_signed()), Signal::SIGKILL)?;
            agent.wait()?;
        }
        self.kill_job(referee);
        Ok(evidence)
    }

    fn evidence(&self, referee: &Referee) -> Evidence {
        Evidence {
            failure: self.plan.failure,
            took_place: self.took_place(),
            opens: self.opens,
            closes: self.closes(),
            ends: self.ends(),
            broken_at: self.broken_at,
            reconnected_at: self.reconnected_at,
            heard: referee.heard(self.number),
            said: self.said.clone(),
        }
    }

    fn took_place(&self) -> bool {
        match self.plan.failure {
            Failure::Nothing | Failure::SlowClock => true,
            Failure::LostAfterCall | Failure::LostBeforeCall | Failure::LateCall => {
                self.line.broken() > 0
            }
            Failure::SecondCall | Failure::BadList => self.line.served() > 0,
            Failure::AgentKilled | Failure::PowerLost => self.killed,
        }
    }
}
