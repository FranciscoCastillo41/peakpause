//! Writes down each site's result, and adds them up in a table.

use std::fmt::Write as _;
use std::fs::File;
use std::io::{BufRead, BufReader, BufWriter, Write};
use std::path::Path;

use anyhow::{Context, Result, ensure};
use jiff::Timestamp;
use serde::{Deserialize, Serialize};

use crate::schedule::Failure;
use crate::verdict::{Rule, Verdict};

#[derive(Debug, Serialize, Deserialize)]
pub struct Run {
    pub started: Timestamp,
    /// The commit of the agent that was tested.
    pub agent: String,
    pub seed: u64,
    pub sites_each: u64,
    pub machine: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Scored {
    pub failure: usize,
    pub site: usize,
    #[serde(flatten)]
    pub verdict: Verdict,
}

pub fn write(path: &Path, run: &Run, sites: &[Scored]) -> Result<()> {
    let mut file = BufWriter::new(File::create(path)?);
    writeln!(file, "{}", serde_json::to_string(run)?)?;
    for site in sites {
        writeln!(file, "{}", serde_json::to_string(site)?)?;
    }
    Ok(file.flush()?)
}

pub fn read(path: &Path) -> Result<(Run, Vec<Scored>)> {
    let mut lines = BufReader::new(File::open(path)?).lines();
    let run = serde_json::from_str(&lines.next().context("the score is empty")??)?;
    let sites = lines.map(|line| Ok(serde_json::from_str(&line?)?)).collect::<Result<_>>()?;
    Ok((run, sites))
}

/// One row for each failure, with a column for each run.
pub fn table(scores: &[(Run, Vec<Scored>)]) -> Result<String> {
    let mut table = String::from("| | What we broke |");
    for (run, _) in scores {
        ensure!(run.agent.len() >= 7, "a score without the agent's commit");
        write!(table, " {} |", &run.agent[..7])?;
    }
    writeln!(table, "\n|---|---|{}", "---|".repeat(scores.len()))?;
    for failure in Failure::ALL {
        write!(table, "| {} | {} |", failure.number(), failure.name())?;
        for (_, sites) in scores {
            write!(table, " {} |", cell(failure, sites))?;
        }
        writeln!(table)?;
    }
    Ok(table)
}

fn cell(failure: Failure, sites: &[Scored]) -> String {
    let group: Vec<_> = sites.iter().filter(|site| site.failure == failure.number()).collect();
    let passed = group.iter().filter(|site| site.verdict.broke.is_empty()).count();
    let mut cell = format!("{passed} of {}", group.len());
    if passed == group.len() {
        return cell;
    }
    let count = |rule| group.iter().filter(|site| site.verdict.broke.contains(&rule)).count();
    let reasons = [
        (Rule::NotTested, "not tested"),
        (Rule::Off, "on during the pause"),
        (Rule::NeverTwo, "two jobs at once"),
        (Rule::Back, "not back in time"),
        (Rule::Honest, "log wrong"),
    ];
    let said = reasons.iter().filter(|reason| count(reason.0) > 0);
    let said: Vec<_> = said.map(|reason| format!("{} {}", count(reason.0), reason.1)).collect();
    let _ = write!(cell, ": {}", said.join(", "));
    cell
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_failed_site_shows_which_rules_it_broke() {
        let run = Run {
            started: Timestamp::UNIX_EPOCH,
            agent: "0123456789".to_owned(),
            seed: 1,
            sites_each: 2,
            machine: String::new(),
        };
        let site = |site, broke| Scored {
            failure: 6,
            site,
            verdict: Verdict { broke, on_in_pause: 0.0, two_at_once: 0.0, back_after: None },
        };
        let sites = vec![site(0, vec![]), site(1, vec![Rule::Off, Rule::Honest])];
        let table = table(&[(run, sites)]).unwrap();
        assert!(table.starts_with("| | What we broke | 0123456 |\n|---|---|---|\n"));
        assert!(
            table.contains("| 6 | Agent killed | 1 of 2: 1 on during the pause, 1 log wrong |")
        );
    }
}
