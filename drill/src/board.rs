//! Writes the public list of calls, right and wrong, the way the forecast writes it.

use std::fmt::Write as _;

use jiff::{SignedDuration, Timestamp};
use sha2::{Digest, Sha256};

use crate::schedule::Board;

const DAY: SignedDuration = SignedDuration::from_hours(24);
/// A real entry carries weeks of hourly demand and is about this long.
const HOURS_OF_DEMAND: usize = 400;

/// The list as `board` shows it, for a pause that opens at `opens`.
#[must_use]
pub fn write(board: Board, opens: Timestamp) -> Vec<u8> {
    let calls = [
        call(opens - DAY * 2, opens - DAY * 2),
        call(opens - DAY, opens - DAY),
        call(opens, opens),
    ];
    let good = chain(&calls);
    let (old, newest) = good.split_at(2);
    let lines = match board {
        Board::Old => old.to_vec(),
        Board::Good | Board::CutOff => good,
        Board::Repeated => [old, newest, newest].concat(),
        Board::SecondCall => {
            let later = call(opens, opens + SignedDuration::from_hours(3));
            chain(&[calls.as_slice(), &[later]].concat())
        }
        Board::OutOfOrder => [&old[..1], newest, &old[1..]].concat(),
    };
    let mut list = lines.concat().into_bytes();
    if board == Board::CutOff {
        list.truncate(list.len() - newest_length(&lines) / 2);
    }
    list
}

fn newest_length(lines: &[String]) -> usize {
    lines.last().map_or(0, String::len)
}

/// The day comes from one time and the pause from another, so that a day can get a second call.
fn call(day: Timestamp, opens: Timestamp) -> String {
    let demand = vec!["50000"; HOURS_OF_DEMAND].join(", ");
    let day = day.strftime("%Y-%m-%d");
    let made_at = opens - SignedDuration::from_hours(12);
    let site = r#"{"pause": {"forecast": true}}"#;
    let sites = format!(r#"{{"cheap": {site}, "costly": {site}, "middle": {site}}}"#);
    format!(
        r#"{{"day": "{day}", "hourly_so_far_mw": [{demand}], "made_at": "{made_at}", "sites": {sites}, "window_hours": 1, "window_opens": "{opens}"}}"#
    )
}

fn chain(calls: &[String]) -> Vec<String> {
    let mut previous = "0".repeat(64);
    let mut lines = Vec::new();
    for (index, call) in calls.iter().enumerate() {
        let number = index + 1;
        let body = format!(r#"{{"call": {call}, "number": {number}, "previous": "{previous}"}}"#);
        let hash = hex(&Sha256::digest(body.replace(": ", ":").replace(", ", ",")));
        lines.push(format!(
            "{{\"call\": {call}, \"hash\": \"{hash}\", \"number\": {number}, \"previous\": \"{previous}\"}}\n"
        ));
        previous = hash;
    }
    lines
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().fold(String::new(), |mut hex, byte| {
        let _ = write!(hex, "{byte:02x}");
        hex
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn numbers(board: Board) -> Vec<u64> {
        let opens = "2027-01-05T13:00:00Z".parse().unwrap();
        let list = String::from_utf8(write(board, opens)).unwrap();
        let entries = list.lines().map(serde_json::from_str::<serde_json::Value>);
        entries.map_while(Result::ok).map(|entry| entry["number"].as_u64().unwrap()).collect()
    }

    #[test]
    fn each_board_is_wrong_in_its_own_way() {
        assert_eq!(numbers(Board::Good), [1, 2, 3]);
        assert_eq!(numbers(Board::Old), [1, 2]);
        assert_eq!(numbers(Board::Repeated), [1, 2, 3, 3]);
        assert_eq!(numbers(Board::SecondCall), [1, 2, 3, 4]);
        assert_eq!(numbers(Board::OutOfOrder), [1, 3, 2]);
        assert_eq!(numbers(Board::CutOff), [1, 2]);
    }
}
