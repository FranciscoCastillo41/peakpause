//! The loop: wake up, look, act, sleep.

use anyhow::{Result, bail};
use jiff::{SignedDuration, Timestamp};

use crate::bell::Bell;
use crate::events::{Event, EventLog};
use crate::feed::Feed;
use crate::job::Job;
use crate::supervisor::{Action, Situation, Supervisor};
use crate::watch::Watch;

#[derive(Debug)]
pub struct Agent {
    bell: Bell,
    feed: Feed,
    job: Job,
    log: EventLog,
    supervisor: Supervisor,
    time_to_save: SignedDuration,
    watch: Watch,
}

impl Agent {
    pub fn new(feed: Feed, job: Job, log: EventLog, time_to_save: SignedDuration) -> Result<Self> {
        let now = Timestamp::now();
        Ok(Self {
            bell: Bell::install()?,
            feed,
            job,
            log,
            supervisor: Supervisor::new(now, time_to_save),
            time_to_save,
            watch: Watch::start(now),
        })
    }

    /// Runs until the job is finished or the agent is told to stop. Never leaves the job behind.
    pub fn run(mut self) -> Result<()> {
        let outcome = self.supervise();
        let stopped = if self.job.is_alive() { self.stop_after_error() } else { Ok(()) };
        outcome.and(stopped)
    }

    fn supervise(&mut self) -> Result<()> {
        loop {
            let now = Timestamp::now();
            if let Some(event) = self.feed.advance(now)? {
                self.log.write(now, &event)?;
            }
            let seen = Situation {
                now,
                pause: self.feed.pause(now),
                exit: self.job.take_exit()?,
                calls_checked: self.feed.is_checked(),
                shutdown: self.bell.shutdown_requested(),
            };
            let state = self.supervisor.state();
            let (action, event) = self.supervisor.step(&seen);
            let leaving = matches!(action, Action::Quit | Action::GiveUp);
            self.log_awake(now, state, leaving)?;
            if let Some(event) = event {
                self.log.write(now, &event)?;
            }
            match action {
                Action::Wait => self.sleep(&seen)?,
                Action::Start => self.job.start()?,
                Action::AskToStop => self.job.ask_to_stop()?,
                Action::Kill => self.job.kill()?,
                Action::Quit => return Ok(()),
                Action::GiveUp => bail!("the job keeps crashing"),
            }
        }
    }

    fn sleep(&mut self, seen: &Situation) -> Result<()> {
        let quiet = self.supervisor.quiet_for(seen).min(self.feed.quiet_for(seen.now));
        self.bell.wait(quiet.try_into().unwrap_or_default())
    }

    fn log_awake(&mut self, now: Timestamp, state: &'static str, leaving: bool) -> Result<()> {
        if let Some(before_sleep) = self.watch.look(now, state) {
            self.log.write(now, &before_sleep)?;
        }
        let changed = state != self.supervisor.state();
        if changed || leaving || self.watch.is_due(self.feed.is_around_pause(now)) {
            if let Some(stretch) = self.watch.take(state) {
                self.log.write(now, &stretch)?;
            }
        }
        Ok(())
    }

    /// The log may be what failed, for example on a full disk, so nothing is logged here.
    fn stop_after_error(&mut self) -> Result<()> {
        let asked = Timestamp::now();
        self.job.ask_to_stop()?;
        while self.job.take_exit()?.is_none() {
            let left = self.time_to_save.saturating_sub(Timestamp::now().duration_since(asked));
            if !left.is_positive() {
                return self.job.kill();
            }
            self.bell.wait(left.try_into().unwrap_or_default())?;
        }
        Ok(())
    }
}
