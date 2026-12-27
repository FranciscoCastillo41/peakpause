//! The loop: wake up, look, act, sleep.

use anyhow::{Result, bail};
use jiff::{SignedDuration, Timestamp};

use crate::bell::Bell;
use crate::events::{Event, EventLog};
use crate::feed::Feed;
use crate::job::Job;
use crate::power::PowerAverage;
use crate::price_watch::PriceWatch;
use crate::supervisor::{Action, Situation, Supervisor};

/// Where the reasons to pause come from.
#[derive(Debug)]
pub struct Sources {
    pub calls: Feed,
    pub prices: Option<PriceWatch>,
}

#[derive(Debug)]
pub struct Agent {
    bell: Bell,
    sources: Sources,
    job: Job,
    log: EventLog,
    power: PowerAverage,
    supervisor: Supervisor,
    time_to_save: SignedDuration,
}

impl Sources {
    fn listen(&mut self, now: Timestamp, log: &mut EventLog) -> Result<()> {
        if let Some(event) = self.calls.advance(now)? {
            log.write(now, &event)?;
        }
        if let Some(event) = self.calls.clock_news() {
            log.write(now, &event)?;
        }
        let Some(prices) = &mut self.prices else { return Ok(()) };
        if let Some(event) = prices.advance(now)? {
            log.write(now, &event)?;
        }
        prices.advise(now).map_or(Ok(()), |event| log.write(now, &event))
    }

    fn are_checked(&self) -> bool {
        self.calls.is_checked() && self.prices.as_ref().is_none_or(PriceWatch::is_checked)
    }

    fn quiet_for(&self, now: Timestamp) -> SignedDuration {
        let prices =
            self.prices.as_ref().map_or(SignedDuration::MAX, |prices| prices.quiet_for(now));
        self.calls.quiet_for(now).min(prices)
    }
}

impl Agent {
    pub fn new(
        sources: Sources,
        job: Job,
        log: EventLog,
        time_to_save: SignedDuration,
    ) -> Result<Self> {
        let now = Timestamp::now();
        Ok(Self {
            bell: Bell::install()?,
            sources,
            supervisor: Supervisor::new(now, time_to_save, job.is_leftover()),
            job,
            log,
            power: PowerAverage::start(),
            time_to_save,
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
            self.sources.listen(now, &mut self.log)?;
            let seen = Situation {
                now,
                pause: self.sources.calls.pause(now),
                exit: self.job.take_exit()?,
                price_too_high: self.sources.prices.as_ref().is_some_and(PriceWatch::must_be_off),
                all_checked: self.sources.are_checked(),
                shutdown: self.bell.shutdown_requested(),
            };
            let state = self.supervisor.state();
            let (action, event) = self.supervisor.step(&seen);
            self.log_power(now, state)?;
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
        let quiet = self.supervisor.quiet_for(seen).min(self.sources.quiet_for(seen.now));
        self.bell.wait(quiet.try_into().unwrap_or_default())
    }

    fn log_power(&mut self, now: Timestamp, state: &'static str) -> Result<()> {
        self.power.read();
        if state == self.supervisor.state() && !self.power.is_due() {
            return Ok(());
        }
        let average: Option<Event> = self.power.take(state);
        average.map_or(Ok(()), |event| self.log.write(now, &event))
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
