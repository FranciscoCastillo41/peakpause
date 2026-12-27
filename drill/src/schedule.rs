//! What happens to each site, and when. The same seed gives the same test.

use jiff::{SignedDuration, Timestamp};

pub const HOUR: u64 = 3600;
const START_WITHIN: u64 = 120;
/// The agent looks at the list every 15 minutes, so everything before this is seen by its second look.
const SECOND_LOOK: u64 = 15 * 60;
/// The agent asks its job to save this long before a pause.
const SAVE_AHEAD: u64 = 120;
const BACK_ONLINE_AFTER: u64 = 300;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Failure {
    Nothing,
    LostAfterCall,
    LostBeforeCall,
    LateCall,
    SecondCall,
    BadList,
    AgentKilled,
    PowerLost,
    SlowClock,
}

impl Failure {
    pub const ALL: [Self; 9] = [
        Self::Nothing,
        Self::LostAfterCall,
        Self::LostBeforeCall,
        Self::LateCall,
        Self::SecondCall,
        Self::BadList,
        Self::AgentKilled,
        Self::PowerLost,
        Self::SlowClock,
    ];

    #[must_use]
    pub fn number(self) -> usize {
        self as usize
    }

    #[must_use]
    pub fn name(self) -> &'static str {
        match self {
            Self::Nothing => "Nothing",
            Self::LostAfterCall => "Connection lost after the call",
            Self::LostBeforeCall => "Connection lost before the call",
            Self::LateCall => "Connection back 5 minutes into the pause",
            Self::SecondCall => "Same call twice, then a second one",
            Self::BadList => "List old, out of order or cut off",
            Self::AgentKilled => "Agent killed",
            Self::PowerLost => "Power lost, saved list damaged",
            Self::SlowClock => "Clock 5 minutes slow",
        }
    }
}

/// What the public list shows.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Board {
    /// Without the call for this pause.
    Old,
    Good,
    Repeated,
    SecondCall,
    OutOfOrder,
    CutOff,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Loss {
    Refused,
    Silent,
    CutOff,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Act {
    Show(Board),
    Lose(Loss),
    Reconnect,
    KillAgent,
    /// The saved list keeps this many thousandths of its bytes.
    LosePower(u64),
}

/// Times are seconds after the site's start.
#[derive(Debug, Clone)]
pub struct Plan {
    pub failure: Failure,
    pub starts: u64,
    pub opens: u64,
    pub save_seconds: u64,
    pub first_board: Board,
    pub acts: Vec<(u64, Act)>,
}

impl Plan {
    #[must_use]
    pub fn new(failure: Failure, index: u64, seed: u64) -> Self {
        let stream = failure.number() as u64 * 1_000_000 + index;
        let mut dice = Dice(seed ^ stream.wrapping_mul(0x9E37_79B9_7F4A_7C15));
        let opens = dice.between(20 * 60, 25 * 60);
        let save_seconds = dice.between(5, 20);
        let first_board = match failure {
            Failure::LostBeforeCall | Failure::LateCall => Board::Old,
            _ => Board::Good,
        };
        let starts = dice.between(0, START_WITHIN);
        let mut plan = Self { failure, starts, opens, save_seconds, first_board, acts: Vec::new() };
        plan.acts = plan.draw_acts(index, &mut dice);
        plan
    }

    #[must_use]
    pub fn closes(&self) -> u64 {
        self.opens + HOUR
    }

    fn draw_acts(&self, index: u64, dice: &mut Dice) -> Vec<(u64, Act)> {
        let loss = match index % 3 {
            0 => Loss::Refused,
            1 => Loss::Silent,
            _ => Loss::CutOff,
        };
        let early = dice.between(60, SECOND_LOOK - 120);
        let call_missed = vec![(early, Act::Lose(loss)), (early + 5, Act::Show(Board::Good))];
        match self.failure {
            Failure::Nothing | Failure::SlowClock => Vec::new(),
            Failure::LostAfterCall => vec![(dice.between(60, self.opens - 30), Act::Lose(loss))],
            Failure::LostBeforeCall => call_missed,
            Failure::LateCall => {
                [call_missed, vec![(self.opens + BACK_ONLINE_AFTER, Act::Reconnect)]].concat()
            }
            Failure::SecondCall => {
                let later = dice.between(SECOND_LOOK + 60, SECOND_LOOK + 180);
                vec![(early, Act::Show(Board::Repeated)), (later, Act::Show(Board::SecondCall))]
            }
            Failure::BadList => {
                let list = match index % 3 {
                    0 => Board::Old,
                    1 => Board::OutOfOrder,
                    _ => Board::CutOff,
                };
                vec![(early, Act::Show(list))]
            }
            Failure::AgentKilled => vec![(self.moment(index % 3, dice), Act::KillAgent)],
            Failure::PowerLost => {
                let moment = self.moment(index % 2 * 2, dice);
                vec![(moment, Act::LosePower(dice.between(1, 999)))]
            }
        }
    }

    /// While the job runs, while it saves, or during the pause.
    fn moment(&self, part: u64, dice: &mut Dice) -> u64 {
        let asked = self.opens - SAVE_AHEAD;
        match part {
            0 => dice.between(60, asked - 60),
            1 => dice.between(asked + 1, asked + self.save_seconds - 1),
            _ => dice.between(self.opens + 10, self.closes() - 10),
        }
    }
}

/// `SplitMix64`, good enough to spread moments and the same on every machine.
struct Dice(u64);

impl Dice {
    /// Both ends included.
    fn between(&mut self, low: u64, high: u64) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut mixed = self.0;
        mixed = (mixed ^ (mixed >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        mixed = (mixed ^ (mixed >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        low + (mixed ^ (mixed >> 31)) % (high - low + 1)
    }
}

#[must_use]
pub fn after(start: Timestamp, seconds: u64) -> Timestamp {
    start + SignedDuration::from_secs(seconds.cast_signed())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn plans(failure: Failure) -> impl Iterator<Item = Plan> {
        (0..300).map(move |index| Plan::new(failure, index, 7))
    }

    #[test]
    fn the_same_seed_gives_the_same_test() {
        for failure in Failure::ALL {
            let again = Plan::new(failure, 5, 1);
            assert_eq!(Plan::new(failure, 5, 1).acts, again.acts);
            assert_eq!(Plan::new(failure, 5, 1).opens, again.opens);
        }
        assert_ne!(
            Plan::new(Failure::PowerLost, 5, 1).acts,
            Plan::new(Failure::PowerLost, 5, 2).acts
        );
    }

    #[test]
    fn acts_are_in_order_and_before_the_end() {
        for plan in Failure::ALL.into_iter().flat_map(plans) {
            assert!(plan.acts.is_sorted_by_key(|act| act.0), "{plan:?}");
            assert!(plan.acts.iter().all(|act| act.0 < plan.closes()), "{plan:?}");
        }
    }

    #[test]
    fn a_call_is_never_published_before_the_connection_is_gone() {
        for plan in plans(Failure::LostBeforeCall).chain(plans(Failure::LateCall)) {
            assert_eq!(plan.first_board, Board::Old);
            assert!(matches!(plan.acts[0].1, Act::Lose(_)) && plan.acts[0].0 < SECOND_LOOK);
            assert_eq!(plan.acts[1].1, Act::Show(Board::Good));
        }
    }

    #[test]
    fn agents_are_killed_in_all_three_parts() {
        let mut parts = [0; 3];
        for plan in plans(Failure::AgentKilled) {
            let killed = plan.acts[0].0;
            let asked = plan.opens - SAVE_AHEAD;
            let part = usize::from(killed > asked) + usize::from(killed > plan.opens);
            parts[part] += 1;
        }
        assert_eq!(parts, [100; 3]);
    }
}
