//! Decides what to do with the job. It does nothing itself, so every case can be tested.

use jiff::{SignedDuration, Timestamp};

use crate::call::Window;
use crate::events::{Cause, Event};

const MAX_CRASHES_IN_A_ROW: u32 = 5;
const FIRST_CRASH_WAIT: SignedDuration = SignedDuration::from_secs(10);
const LEFTOVER_LOOK: SignedDuration = SignedDuration::from_secs(1);
/// A job that ran this long before it crashed is not in a crash loop.
const LONG_RUN: SignedDuration = SignedDuration::from_mins(10);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Exit {
    Finished,
    Saved,
    Failed {
        code: Option<i32>,
        signal: Option<i32>,
    },
    /// Another agent started it, so nobody saw how it left.
    Unseen,
}

/// What the agent sees when it wakes up.
#[derive(Debug, Clone, Copy)]
pub struct Situation {
    pub now: Timestamp,
    /// The pause in force, or the next one.
    pub pause: Option<Window>,
    pub exit: Option<Exit>,
    /// The price rule wants the job off, for nobody knows how long.
    pub price_too_high: bool,
    /// False until the calls and the price were looked up once, so the job never starts into a pause.
    pub all_checked: bool,
    pub shutdown: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Action {
    Wait,
    Start,
    AskToStop,
    Kill,
    Quit,
    GiveUp,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Phase {
    Stopped { since: Timestamp, wait: SignedDuration },
    Running { since: Timestamp },
    Stopping { since: Timestamp, allowed: SignedDuration, killed: bool },
}

#[derive(Debug)]
pub struct Supervisor {
    phase: Phase,
    crashes: u32,
    time_to_save: SignedDuration,
    /// The job was started by an earlier agent that was killed, and it is still there.
    leftover: bool,
}

impl Supervisor {
    #[must_use]
    pub fn new(now: Timestamp, time_to_save: SignedDuration, leftover: bool) -> Self {
        let phase = if leftover {
            Phase::Running { since: now }
        } else {
            Phase::Stopped { since: now, wait: SignedDuration::ZERO }
        };
        Self { phase, crashes: 0, time_to_save, leftover }
    }

    #[must_use]
    pub fn state(&self) -> &'static str {
        match self.phase {
            Phase::Stopped { .. } => "stopped",
            Phase::Running { .. } => "running",
            Phase::Stopping { .. } => "stopping",
        }
    }

    /// The next action, and what to log before taking it.
    pub fn step(&mut self, seen: &Situation) -> (Action, Option<Event<'static>>) {
        if let Some(exit) = seen.exit {
            let (action, event) = self.after_exit(seen.now, exit);
            return (action, Some(event));
        }
        match self.phase {
            Phase::Stopped { since, wait } => self.while_stopped(seen, since, wait),
            Phase::Running { .. } => self.while_running(seen),
            Phase::Stopping { since, allowed, killed: false }
                if seen.now.duration_since(since) >= allowed =>
            {
                self.phase = Phase::Stopping { since, allowed, killed: true };
                (Action::Kill, None)
            }
            Phase::Stopping { .. } => (Action::Wait, None),
        }
    }

    /// How long nothing will change unless the job exits or a signal arrives.
    #[must_use]
    pub fn quiet_for(&self, seen: &Situation) -> SignedDuration {
        let until_pause = seen.pause.map_or(SignedDuration::MAX, |pause| {
            pause.opens.duration_since(seen.now).saturating_sub(self.time_to_save)
        });
        match self.phase {
            Phase::Stopped { .. } if !seen.all_checked => SignedDuration::MAX,
            Phase::Stopped { .. } if seen.price_too_high => SignedDuration::MAX,
            Phase::Stopped { .. } if self.window_is_near(seen) => seen
                .pause
                .map_or(SignedDuration::ZERO, |pause| pause.closes.duration_since(seen.now)),
            Phase::Stopped { since, wait } => wait.saturating_sub(seen.now.duration_since(since)),
            Phase::Running { .. } => until_pause,
            // No signal says that somebody else's child has left.
            Phase::Stopping { .. } if self.leftover => LEFTOVER_LOOK,
            Phase::Stopping { killed: true, .. } => SignedDuration::MAX,
            Phase::Stopping { since, allowed, .. } => {
                allowed.saturating_sub(seen.now.duration_since(since))
            }
        }
    }

    /// True from early enough before the window that the job can save and be gone when it opens.
    fn window_is_near(&self, seen: &Situation) -> bool {
        seen.pause.is_some_and(|pause| {
            pause.opens.duration_since(seen.now) <= self.time_to_save && seen.now < pause.closes
        })
    }

    fn reason_to_be_off(&self, seen: &Situation) -> Option<Cause> {
        if self.leftover {
            return Some(Cause::Leftover);
        }
        if self.window_is_near(seen) {
            return Some(Cause::Call);
        }
        seen.price_too_high.then_some(Cause::Price)
    }

    fn while_stopped(
        &mut self,
        seen: &Situation,
        since: Timestamp,
        wait: SignedDuration,
    ) -> (Action, Option<Event<'static>>) {
        if seen.shutdown {
            return (Action::Quit, None);
        }
        let ready = seen.all_checked && self.reason_to_be_off(seen).is_none();
        if !ready || seen.now.duration_since(since) < wait {
            return (Action::Wait, None);
        }
        self.phase = Phase::Running { since: seen.now };
        (Action::Start, Some(Event::Started))
    }

    fn while_running(&mut self, seen: &Situation) -> (Action, Option<Event<'static>>) {
        let event = match self.reason_to_be_off(seen) {
            Some(because) => Event::PauseRequested { because },
            None if seen.shutdown => Event::ShutdownRequested,
            None => return (Action::Wait, None),
        };
        let until_open = seen.pause.map(|pause| pause.opens.duration_since(seen.now));
        let allowed = until_open
            .filter(SignedDuration::is_positive)
            .map_or(self.time_to_save, |left| left.min(self.time_to_save));
        self.phase = Phase::Stopping { since: seen.now, allowed, killed: false };
        (Action::AskToStop, Some(event))
    }

    fn after_exit(&mut self, now: Timestamp, exit: Exit) -> (Action, Event<'static>) {
        self.leftover = false;
        let phase = std::mem::replace(
            &mut self.phase,
            Phase::Stopped { since: now, wait: SignedDuration::ZERO },
        );
        match (phase, exit) {
            (_, Exit::Finished) => (Action::Quit, Event::Finished),
            (Phase::Running { .. } | Phase::Stopped { .. }, Exit::Unseen) => {
                (Action::Wait, Event::Stopped { saved: None, killed: false, seconds_to_stop: 0.0 })
            }
            (Phase::Stopping { since, killed, .. }, _) => {
                self.crashes = 0;
                let seconds_to_stop = now.duration_since(since).as_secs_f64();
                let saved = (exit != Exit::Unseen).then_some(exit == Exit::Saved);
                (Action::Wait, Event::Stopped { saved, killed, seconds_to_stop })
            }
            (Phase::Running { since } | Phase::Stopped { since, .. }, _) => {
                self.after_crash(now, now.duration_since(since), exit)
            }
        }
    }

    fn after_crash(
        &mut self,
        now: Timestamp,
        ran_for: SignedDuration,
        exit: Exit,
    ) -> (Action, Event<'static>) {
        if ran_for >= LONG_RUN {
            self.crashes = 0;
        }
        let wait = FIRST_CRASH_WAIT.saturating_mul(2_i32.saturating_pow(self.crashes));
        self.phase = Phase::Stopped { since: now, wait };
        self.crashes = self.crashes.saturating_add(1);
        let give_up = self.crashes >= MAX_CRASHES_IN_A_ROW;
        let action = if give_up { Action::GiveUp } else { Action::Wait };
        let (code, signal) = match exit {
            Exit::Failed { code, signal } => (code, signal),
            Exit::Finished | Exit::Saved | Exit::Unseen => (None, None),
        };
        (action, Event::Crashed { code, signal, in_a_row: self.crashes })
    }
}

#[cfg(test)]
#[expect(clippy::arithmetic_side_effects, reason = "small made-up times")]
mod tests {
    use super::*;

    const TIME_TO_SAVE: SignedDuration = SignedDuration::from_secs(120);
    const CRASH: Exit = Exit::Failed { code: Some(1), signal: None };

    fn at(second: i64) -> Timestamp {
        Timestamp::from_second(second).unwrap()
    }

    fn window(opens: i64, closes: i64) -> Window {
        Window { opens: at(opens), closes: at(closes) }
    }

    fn seen(second: i64, pause: Option<Window>, exit: Option<Exit>) -> Situation {
        Situation {
            now: at(second),
            pause,
            exit,
            price_too_high: false,
            all_checked: true,
            shutdown: false,
        }
    }

    fn running(second: i64) -> Supervisor {
        let mut supervisor = Supervisor::new(at(second), TIME_TO_SAVE, false);
        assert_eq!(supervisor.step(&seen(second, None, None)).0, Action::Start);
        supervisor
    }

    #[test]
    fn the_job_saves_before_the_window_and_returns_after_it() {
        let pause = Some(window(1000, 2000));
        let mut supervisor = running(0);
        assert_eq!(supervisor.step(&seen(879, pause, None)), (Action::Wait, None));
        assert_eq!(supervisor.quiet_for(&seen(879, pause, None)).as_secs(), 1);
        let asked = supervisor.step(&seen(880, pause, None));
        assert_eq!(
            asked,
            (Action::AskToStop, Some(Event::PauseRequested { because: Cause::Call }))
        );
        let stopped = Event::Stopped { saved: Some(true), killed: false, seconds_to_stop: 3.0 };
        assert_eq!(
            supervisor.step(&seen(883, pause, Some(Exit::Saved))),
            (Action::Wait, Some(stopped))
        );
        assert_eq!(supervisor.step(&seen(1999, pause, None)), (Action::Wait, None));
        assert_eq!(supervisor.quiet_for(&seen(1999, pause, None)).as_secs(), 1);
        assert_eq!(supervisor.step(&seen(2000, None, None)), (Action::Start, Some(Event::Started)));
    }

    #[test]
    fn a_call_that_arrives_late_still_leaves_time_to_save() {
        let pause = Some(window(1000, 2000));
        let mut supervisor = running(0);
        assert_eq!(supervisor.step(&seen(1500, pause, None)).0, Action::AskToStop);
        assert_eq!(supervisor.step(&seen(1619, pause, None)).0, Action::Wait);
        assert_eq!(supervisor.step(&seen(1620, pause, None)).0, Action::Kill);
        assert_eq!(supervisor.step(&seen(1621, pause, None)).0, Action::Wait);
    }

    #[test]
    fn a_high_price_stops_the_job_until_it_is_over() {
        let high = |second, exit| Situation { price_too_high: true, ..seen(second, None, exit) };
        let mut supervisor = running(0);
        let asked = supervisor.step(&high(50, None));
        assert_eq!(
            asked,
            (Action::AskToStop, Some(Event::PauseRequested { because: Cause::Price }))
        );
        assert_eq!(supervisor.step(&high(169, None)).0, Action::Wait);
        assert_eq!(supervisor.step(&high(170, None)).0, Action::Kill);
        assert_eq!(supervisor.step(&high(170, Some(CRASH))).0, Action::Wait);
        assert_eq!(supervisor.step(&high(9000, None)).0, Action::Wait);
        assert_eq!(supervisor.quiet_for(&high(9000, None)), SignedDuration::MAX);
        assert_eq!(supervisor.step(&seen(9001, None, None)).0, Action::Start);
    }

    #[test]
    fn a_high_price_never_keeps_the_job_alive_into_a_window() {
        let pause = Some(window(1000, 2000));
        let high = |second| Situation { price_too_high: true, ..seen(second, pause, None) };
        for asked in [100, 879, 881, 999] {
            let mut supervisor = running(0);
            assert_eq!(supervisor.step(&high(asked)).0, Action::AskToStop);
            let left = supervisor.quiet_for(&high(asked)).as_secs();
            assert_eq!(left, 120.min(1000 - asked));
            assert_eq!(supervisor.step(&high(asked + left)).0, Action::Kill);
        }
    }

    #[test]
    fn a_low_price_does_not_end_the_pause_of_a_call() {
        let pause = Some(window(1000, 2000));
        let mut supervisor = running(0);
        let high = Situation { price_too_high: true, ..seen(500, pause, None) };
        assert_eq!(supervisor.step(&high).0, Action::AskToStop);
        assert_eq!(supervisor.step(&seen(1500, pause, Some(Exit::Saved))).0, Action::Wait);
        assert_eq!(supervisor.step(&seen(1999, pause, None)).0, Action::Wait);
        assert_eq!(supervisor.step(&seen(2000, None, None)).0, Action::Start);
    }

    #[test]
    fn a_job_that_keeps_crashing_waits_longer_each_time_and_is_given_up() {
        let mut supervisor = running(0);
        let mut second = 0;
        for wait in [10, 20, 40, 80] {
            assert_eq!(supervisor.step(&seen(second, None, Some(CRASH))).0, Action::Wait);
            assert_eq!(supervisor.step(&seen(second + wait - 1, None, None)).0, Action::Wait);
            second += wait;
            assert_eq!(supervisor.step(&seen(second, None, None)).0, Action::Start);
        }
        assert_eq!(supervisor.step(&seen(second, None, Some(CRASH))).0, Action::GiveUp);
    }

    #[test]
    fn a_crash_after_a_long_run_starts_the_count_again() {
        let mut supervisor = running(0);
        for run in 1..20 {
            let (action, _) = supervisor.step(&seen(run * 1000, None, Some(CRASH)));
            assert_eq!(action, Action::Wait);
            assert_eq!(supervisor.step(&seen(run * 1000 + 10, None, None)).0, Action::Start);
        }
    }

    #[test]
    fn a_leftover_job_is_gone_before_a_new_one_starts() {
        for (opens, killed_at) in [(5000, 120), (50, 50)] {
            let pause = Some(window(opens, opens + 100));
            let mut supervisor = Supervisor::new(at(0), TIME_TO_SAVE, true);
            let asked = supervisor.step(&seen(0, pause, None));
            let because = Cause::Leftover;
            assert_eq!(asked, (Action::AskToStop, Some(Event::PauseRequested { because })));
            assert_eq!(supervisor.quiet_for(&seen(0, pause, None)), LEFTOVER_LOOK);
            assert_eq!(supervisor.step(&seen(killed_at - 1, pause, None)).0, Action::Wait);
            assert_eq!(supervisor.step(&seen(killed_at, pause, None)).0, Action::Kill);
            let gone = supervisor.step(&seen(killed_at + 1, pause, Some(Exit::Unseen)));
            let seconds_to_stop = f64::from(i32::try_from(killed_at + 1).unwrap());
            let stopped = Event::Stopped { saved: None, killed: true, seconds_to_stop };
            assert_eq!(gone, (Action::Wait, Some(stopped)));
        }
    }

    #[test]
    fn a_leftover_job_that_left_by_itself_is_not_a_crash() {
        let mut supervisor = Supervisor::new(at(0), TIME_TO_SAVE, true);
        let (action, event) = supervisor.step(&seen(0, None, Some(Exit::Unseen)));
        assert_eq!(action, Action::Wait);
        assert!(matches!(event, Some(Event::Stopped { saved: None, .. })));
        assert_eq!(supervisor.step(&seen(0, None, None)).0, Action::Start);
    }

    #[test]
    fn nothing_starts_before_everything_is_checked() {
        let mut supervisor = Supervisor::new(at(0), TIME_TO_SAVE, false);
        let unchecked = Situation { all_checked: false, ..seen(60, None, None) };
        assert_eq!(supervisor.step(&unchecked), (Action::Wait, None));
        assert_eq!(supervisor.step(&seen(61, None, None)).0, Action::Start);
    }

    #[test]
    fn a_shutdown_saves_the_job_and_then_quits() {
        let mut supervisor = running(0);
        let stopping = |second, exit| Situation { shutdown: true, ..seen(second, None, exit) };
        assert_eq!(supervisor.step(&stopping(5, None)).0, Action::AskToStop);
        assert_eq!(supervisor.step(&stopping(6, Some(Exit::Saved))).0, Action::Wait);
        assert_eq!(supervisor.step(&stopping(6, None)).0, Action::Quit);
    }

    /// Every window position, against jobs that save at once, slowly, never, or crash.
    #[test]
    fn the_job_is_never_alive_inside_a_window() {
        for opens in 0..400 {
            for time_to_stop in [0, 7, 119, 120, 100_000] {
                for crash_every in [90, 100_000] {
                    simulate(opens, time_to_stop, crash_every);
                }
            }
        }
    }

    fn simulate(opens: i64, time_to_stop: i64, crash_every: i64) {
        let pause = Some(window(opens, opens + 100));
        let mut supervisor = Supervisor::new(at(0), TIME_TO_SAVE, false);
        let (mut started, mut leaves): (Option<i64>, Option<(i64, Exit)>) = (None, None);
        let mut starts_after_window = 0;
        let mut second = 0;
        while second < 1000 {
            let exit = leaves.take_if(|(when, _)| *when <= second).map(|(_, exit)| exit);
            if exit.is_some() {
                started = None;
            }
            let now = seen(second, pause.filter(|pause| at(second) < pause.closes), exit);
            let (action, _) = supervisor.step(&now);
            match action {
                Action::Start => {
                    assert_eq!(started, None, "started twice");
                    started = Some(second);
                    leaves = Some((second + crash_every, CRASH));
                    starts_after_window += i32::from(second >= opens + 100);
                }
                Action::AskToStop => leaves = Some((second + time_to_stop, Exit::Saved)),
                Action::Kill => leaves = Some((second, CRASH)),
                Action::GiveUp => return,
                Action::Quit => panic!("nobody asked for this"),
                Action::Wait => {
                    let inside = (opens..opens + 100).contains(&second);
                    assert!(!inside || started.is_none(), "alive at {second}, window at {opens}");
                    let quiet = supervisor.quiet_for(&now).as_secs();
                    let next_exit = leaves.map_or(i64::MAX, |(when, _)| when);
                    let next = second.saturating_add(quiet).min(next_exit);
                    assert!(next > second || exit.is_some(), "busy loop at {second}");
                    second = next;
                }
            }
        }
        assert!(starts_after_window > 0, "never came back, window at {opens}");
    }
}
