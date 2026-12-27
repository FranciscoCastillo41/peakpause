//! Gives one program a wrong clock, with the libfaketime library.

use std::path::Path;
use std::process::Command;

use anyhow::{Context, Result};
use jiff::Timestamp;

const PLACES: [&str; 3] = [
    "/usr/lib/x86_64-linux-gnu/faketime/libfaketime.so.1",
    "/usr/lib/aarch64-linux-gnu/faketime/libfaketime.so.1",
    "/usr/lib64/faketime/libfaketime.so.1",
];

/// `by` is a shift such as "-300s".
pub fn shift(command: &mut Command, by: &str) -> Result<()> {
    let library = PLACES.iter().find(|place| Path::new(place).exists());
    command
        .env("LD_PRELOAD", library.context("libfaketime is not installed")?)
        .env("FAKETIME", by)
        .env("FAKETIME_DONT_FAKE_MONOTONIC", "1");
    Ok(())
}

/// How many seconds a program with this shift is behind, as it sees the time itself.
pub fn seconds_behind(by: &str) -> Result<i64> {
    let mut date = Command::new("date");
    shift(&mut date, by)?;
    let said: i64 = String::from_utf8(date.arg("+%s").output()?.stdout)?.trim().parse()?;
    Ok(Timestamp::now().as_second() - said)
}
