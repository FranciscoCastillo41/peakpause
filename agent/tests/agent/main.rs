#![expect(
    clippy::arithmetic_side_effects,
    clippy::disallowed_methods,
    clippy::unwrap_used,
    reason = "a failing test should panic, and a test may block and read whole files"
)]

mod budgets;
mod calls;
mod pausing;
mod prices;
