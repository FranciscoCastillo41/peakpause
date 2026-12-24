//! Writes call logs the way the forecast does, with windows around the present.

use std::fmt::Write as _;
use std::path::Path;

use jiff::{SignedDuration, Timestamp};
use sha2::{Digest, Sha256};

pub fn from_now(seconds: i64) -> Timestamp {
    Timestamp::now().checked_add(SignedDuration::from_secs(seconds)).unwrap()
}

/// A log of `count` calls. The last one pauses every site for an hour from `opens`.
pub fn call_log(count: u32, opens: Timestamp) -> String {
    let mut log = String::new();
    let mut previous = "0".repeat(64);
    for number in 1..=count {
        let ago =
            SignedDuration::from_hours(24).checked_mul((count - number).cast_signed()).unwrap();
        let call = call(opens.checked_sub(ago).unwrap());
        let body = format!(r#"{{"call": {call}, "number": {number}, "previous": "{previous}"}}"#);
        let compact = body.replace(": ", ":").replace(", ", ",");
        let hash = hex(&Sha256::digest(compact));
        writeln!(
            log,
            r#"{{"call": {call}, "hash": "{hash}", "number": {number}, "previous": "{previous}"}}"#
        )
        .unwrap();
        previous = hash;
    }
    log
}

pub fn write_call(path: &Path, opens: Timestamp) {
    std::fs::write(path, call_log(3, opens)).unwrap();
}

fn call(opens: Timestamp) -> String {
    let day = opens.strftime("%Y-%m-%d");
    let made_at = opens.checked_sub(SignedDuration::from_hours(12)).unwrap();
    let site = r#"{"pause": {"forecast": true}}"#;
    let sites = format!(r#"{{"cheap": {site}, "costly": {site}, "middle": {site}}}"#);
    format!(
        r#"{{"day": "{day}", "made_at": "{made_at}", "sites": {sites}, "window_hours": 1, "window_opens": "{opens}"}}"#
    )
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().fold(String::new(), |mut hex, byte| {
        write!(hex, "{byte:02x}").unwrap();
        hex
    })
}
