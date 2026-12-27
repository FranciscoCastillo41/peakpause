//! Listens to the jobs and notes on its own clock which one is alive.

use std::os::unix::net::UnixDatagram;
use std::path::Path;
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;

use anyhow::Result;
use jiff::{SignedDuration, Timestamp};

/// Four signs of life in a row are missing.
const SILENCE: SignedDuration = SignedDuration::from_secs(1);

/// One copy of the job, heard without a break.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Heard {
    pub pid: i32,
    pub from: Timestamp,
    pub until: Timestamp,
}

#[derive(Debug)]
pub struct Referee {
    sites: Arc<Vec<Mutex<Vec<Heard>>>>,
}

impl Referee {
    pub fn listen(socket: &Path, sites: usize) -> Result<Self> {
        let receiver = UnixDatagram::bind(socket)?;
        let sites: Arc<Vec<_>> = Arc::new((0..sites).map(|_| Mutex::default()).collect());
        let noted = Arc::clone(&sites);
        thread::spawn(move || {
            let mut sign = [0; 64];
            while let Ok(length) = receiver.recv(&mut sign) {
                let now = Timestamp::now();
                let Some((site, pid)) = read(&sign[..length]) else { continue };
                if let Some(heard) = noted.get(site) {
                    note(&mut heard.lock().unwrap_or_else(PoisonError::into_inner), pid, now);
                }
            }
        });
        Ok(Self { sites })
    }

    #[must_use]
    pub fn heard(&self, site: usize) -> Vec<Heard> {
        self.sites[site].lock().unwrap_or_else(PoisonError::into_inner).clone()
    }
}

fn read(sign: &[u8]) -> Option<(usize, i32)> {
    let (site, pid) = str::from_utf8(sign).ok()?.split_once(' ')?;
    Some((site.parse().ok()?, pid.parse().ok()?))
}

fn note(heard: &mut Vec<Heard>, pid: i32, now: Timestamp) {
    match heard.iter_mut().rev().find(|one| one.pid == pid) {
        Some(one) if now.duration_since(one.until) <= SILENCE => one.until = now,
        _ => heard.push(Heard { pid, from: now, until: now }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn two_copies_and_a_silence_are_kept_apart() {
        let at = |millisecond| Timestamp::from_millisecond(millisecond).unwrap();
        let mut heard = Vec::new();
        for (pid, millisecond) in [(1, 0), (1, 900), (2, 1000), (1, 1500), (2, 1900), (1, 3000)] {
            note(&mut heard, pid, at(millisecond));
        }
        let one = |pid, from, until| Heard { pid, from: at(from), until: at(until) };
        assert_eq!(heard, [one(1, 0, 1500), one(2, 1000, 1900), one(1, 3000, 3000)]);
    }
}
