//! Checks the public call log without trusting where it came from.
//!
//! The log is written by `forecast/src/peakcall/ledger.py`. Its hash covers each entry without
//! spaces, while the line itself has them, so the digest is taken straight from the line's bytes.

use std::io::{BufRead, Read};
use std::mem;

use anyhow::{Context, Result, ensure};
use sha2::{Digest, Sha256};

/// About eighteen years of calls.
pub const MAX_LEDGER_BYTES: u64 = 16 * 1024 * 1024;
const MAX_LINE_BYTES: u64 = 64 * 1024;

const HASH_LENGTH: usize = 64;
const FIRST_PREVIOUS: Hash = [b'0'; HASH_LENGTH];
const HEX: &[u8; 16] = b"0123456789abcdef";

type Hash = [u8; HASH_LENGTH];

/// The last entry of a checked log. A later log must still contain it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Tip {
    pub number: u64,
    hash: Hash,
}

/// Keeps the last two lines, because the next call comes out before today's window is over.
#[derive(Debug, Default)]
pub struct LedgerReader {
    newest: Vec<u8>,
    previous: Vec<u8>,
}

impl LedgerReader {
    /// Checks every entry, and that `known` is still among them.
    pub fn read(&mut self, input: impl BufRead, known: Option<Tip>) -> Result<Option<Tip>> {
        self.read_each(input, known, |_, _| Ok(()))
    }

    /// The same, and hands over each entry's number and call once it is checked.
    pub fn read_each(
        &mut self,
        input: impl BufRead,
        known: Option<Tip>,
        mut visit: impl FnMut(u64, &[u8]) -> Result<()>,
    ) -> Result<Option<Tip>> {
        self.newest.clear();
        self.previous.clear();
        // One byte over the limit, so a log that is too long fails instead of looking complete.
        let mut input = input.take(MAX_LEDGER_BYTES.saturating_add(1));
        let mut tip = None;
        while self.read_line(&mut input)? {
            let entry = Entry::split(&self.newest).context("an entry has the wrong shape")?;
            let next = entry.follow(tip)?;
            if let Some(known) = known.filter(|known| known.number == next.number) {
                ensure!(known == next, "entry {} was rewritten", next.number);
            }
            visit(next.number, entry.call)?;
            tip = Some(next);
        }
        ensure!(input.limit() > 0, "the log is over {MAX_LEDGER_BYTES} bytes");
        let length = tip.map_or(0, |tip| tip.number);
        let known_length = known.map_or(0, |known| known.number);
        ensure!(length >= known_length, "the log lost entries: {length} left of {known_length}");
        Ok(tip)
    }

    /// The JSON of the last two calls, newest first.
    pub fn latest_calls(&self) -> impl Iterator<Item = &[u8]> {
        [&self.newest, &self.previous]
            .into_iter()
            .filter_map(|line| Entry::split(line).map(|entry| entry.call))
    }

    fn read_line(&mut self, input: &mut impl BufRead) -> Result<bool> {
        if input.fill_buf()?.is_empty() {
            return Ok(false);
        }
        mem::swap(&mut self.newest, &mut self.previous);
        self.newest.clear();
        input.take(MAX_LINE_BYTES).read_until(b'\n', &mut self.newest)?;
        ensure!(self.newest.ends_with(b"\n"), "a line is cut off or over {MAX_LINE_BYTES} bytes");
        Ok(true)
    }
}

struct Entry<'a> {
    call: &'a [u8],
    hash: &'a Hash,
    number: &'a [u8],
    previous: &'a Hash,
}

impl<'a> Entry<'a> {
    /// Takes `{"call": …, "hash": "…", "number": …, "previous": "…"}` apart from both ends.
    fn split(line: &'a [u8]) -> Option<Self> {
        let rest = line.strip_prefix(br#"{"call": "#)?.strip_suffix(b"\"}\n")?;
        let (rest, previous) = rest.split_last_chunk()?;
        let rest = rest.strip_suffix(br#", "previous": ""#)?;
        let digits = rest.iter().rev().take_while(|byte| byte.is_ascii_digit()).count();
        let (rest, number) = rest.split_at_checked(rest.len().checked_sub(digits)?)?;
        let rest = rest.strip_suffix(br#"", "number": "#)?;
        let (rest, hash) = rest.split_last_chunk()?;
        let call = rest.strip_suffix(br#", "hash": ""#)?;
        Some(Self { call, hash, number, previous })
    }

    fn follow(&self, tip: Option<Tip>) -> Result<Tip> {
        let number = tip.map_or(0, |tip| tip.number).saturating_add(1);
        let written: u64 = str::from_utf8(self.number)?.parse()?;
        ensure!(written == number, "entry {number} was removed or reordered");
        let previous = tip.map_or(FIRST_PREVIOUS, |tip| tip.hash);
        ensure!(*self.previous == previous, "entry {number} does not follow the one before it");
        ensure!(*self.hash == self.digest(), "entry {number} was changed");
        Ok(Tip { number, hash: *self.hash })
    }

    fn digest(&self) -> Hash {
        let mut hasher = Sha256::new();
        hasher.update(br#"{"call":"#);
        for_each_compact_part(self.call, |part| hasher.update(part));
        hasher.update(br#","number":"#);
        hasher.update(self.number);
        hasher.update(br#","previous":""#);
        hasher.update(self.previous);
        hasher.update(b"\"}");
        to_hex(&hasher.finalize().into())
    }
}

/// Visits the JSON without the spaces between its values. Spaces inside strings stay.
fn for_each_compact_part(json: &[u8], mut visit: impl FnMut(&[u8])) {
    let mut in_string = false;
    let mut escaped = false;
    for part in json.split_inclusive(|&byte| {
        let ends_part = !escaped && (byte == b'"' || (byte == b' ' && !in_string));
        in_string ^= !escaped && byte == b'"';
        escaped = !escaped && byte == b'\\';
        ends_part
    }) {
        // Only a space outside a string ends a part with a space, except at the very end.
        visit(part.strip_suffix(b" ").unwrap_or(part));
    }
}

fn to_hex(digest: &[u8; 32]) -> Hash {
    let mut hex = FIRST_PREVIOUS;
    for (pair, byte) in hex.chunks_exact_mut(2).zip(digest) {
        for (digit, nibble) in pair.iter_mut().zip([byte >> 4, byte & 0xf]) {
            *digit = HEX.get(usize::from(nibble)).copied().unwrap_or(b'?');
        }
    }
    hex
}

#[cfg(test)]
mod tests {
    use super::*;

    const WRITTEN_BY_PYTHON: &[u8] = include_bytes!("../tests/data/calls.jsonl");

    fn read(log: &[u8], known: Option<Tip>) -> Result<Option<Tip>> {
        LedgerReader::default().read(log, known)
    }

    fn first_lines(count: usize) -> Vec<u8> {
        WRITTEN_BY_PYTHON
            .split_inclusive(|&byte| byte == b'\n')
            .take(count)
            .collect::<Vec<_>>()
            .concat()
    }

    #[test]
    fn a_log_written_by_the_forecast_is_accepted() {
        assert_eq!(read(WRITTEN_BY_PYTHON, None).unwrap().unwrap().number, 3);
        assert_eq!(read(b"", None).unwrap(), None);
    }

    #[test]
    fn changing_any_byte_is_caught() {
        for position in 0..WRITTEN_BY_PYTHON.len() {
            for replacement in [b' ', b'0', b'"', b'\n', WRITTEN_BY_PYTHON[position] ^ 1] {
                let mut log = WRITTEN_BY_PYTHON.to_vec();
                if mem::replace(&mut log[position], replacement) != replacement {
                    assert!(read(&log, None).is_err(), "byte {position} became {replacement}");
                }
            }
        }
    }

    #[test]
    fn cutting_the_log_anywhere_is_caught_once_its_end_is_known() {
        let tip = read(WRITTEN_BY_PYTHON, None).unwrap();
        for length in 0..WRITTEN_BY_PYTHON.len() {
            assert!(read(&WRITTEN_BY_PYTHON[..length], tip).is_err(), "cut to {length}");
        }
    }

    #[test]
    fn a_log_may_grow_but_not_be_replaced() {
        let known = read(&first_lines(2), None).unwrap();
        assert_eq!(read(WRITTEN_BY_PYTHON, known).unwrap().unwrap().number, 3);

        let forged = Tip { hash: [b'a'; HASH_LENGTH], ..known.unwrap() };
        let error = read(WRITTEN_BY_PYTHON, Some(forged)).unwrap_err();
        assert_eq!(error.to_string(), "entry 2 was rewritten");
    }

    #[test]
    fn a_log_without_end_is_refused() {
        let endless = std::io::BufReader::new(std::io::repeat(b'x'));
        let error = LedgerReader::default().read(endless, None).unwrap_err();
        assert!(error.to_string().starts_with("a line is cut off"));
    }

    #[test]
    fn only_spaces_between_values_are_dropped() {
        let mut compact = Vec::new();
        let spaced = br#"{"a": "x: \" y, \\", "b": [1, 2.5], "c d": " "}"#;
        for_each_compact_part(spaced, |part| compact.extend_from_slice(part));
        assert_eq!(compact, br#"{"a":"x: \" y, \\","b":[1,2.5],"c d":" "}"#);
    }
}
