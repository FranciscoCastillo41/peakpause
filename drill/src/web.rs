//! The public list behind HTTPS, and a line to it for each site that can be cut.

use std::fs;
use std::io::{self, Read, Write};
use std::net::{Shutdown, SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::Duration;

use anyhow::{Context, Result, ensure};
use jiff::Timestamp;

use crate::faketime;
use crate::schedule::Loss;

/// More than the greeting of the server, less than the list.
const BYTES_BEFORE_CUT: u64 = 4000;
const LONGEST_SILENCE: Duration = Duration::from_secs(90);

/// The system's openssl serves the files, so the agent's own curl checks a real certificate.
#[derive(Debug)]
pub struct Server {
    process: Child,
    address: SocketAddr,
}

impl Server {
    pub fn start(folder: &Path) -> Result<Self> {
        let address = TcpListener::bind("127.0.0.1:0")?.local_addr()?;
        let process = Command::new("openssl")
            .current_dir(folder)
            .args(["s_server", "-HTTP", "-quiet", "-cert", "cert.pem", "-key", "key.pem"])
            .args(["-accept", &address.to_string()])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .context("cannot run openssl")?;
        Ok(Self { process, address })
    }

    pub fn is_up(&mut self) -> Result<bool> {
        Ok(self.process.try_wait()?.is_none())
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.process.kill();
        let _ = self.process.wait();
    }
}

/// Dated a day back, because one group of sites lives in the past.
pub fn make_certificate(folder: &Path) -> Result<()> {
    let mut openssl = Command::new("openssl");
    faketime::shift(&mut openssl, "-1d")?;
    let made = openssl
        .current_dir(folder)
        .args(["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes"])
        .args(["-keyout", "key.pem", "-out", "cert.pem", "-days", "30", "-subj", "/CN=drill"])
        .args(["-addext", "subjectAltName=IP:127.0.0.1"])
        .output()?;
    ensure!(made.status.success(), "openssl: {}", String::from_utf8_lossy(&made.stderr));
    Ok(())
}

#[derive(Debug, Default)]
struct State {
    list: Vec<u8>,
    loss: Option<Loss>,
    served: u32,
    broken: u32,
}

#[derive(Debug)]
pub struct Line {
    state: Mutex<State>,
    server: SocketAddr,
    file: PathBuf,
    pub url: String,
}

impl Line {
    pub fn open(server: &Server, folder: &Path, site: usize) -> Result<Arc<Self>> {
        let listener = TcpListener::bind("127.0.0.1:0")?;
        let name = format!("{site}.http");
        let line = Arc::new(Self {
            state: Mutex::default(),
            server: server.address,
            file: folder.join(&name),
            url: format!("https://{}/{name}", listener.local_addr()?),
        });
        let answering = Arc::clone(&line);
        thread::spawn(move || {
            for caller in listener.incoming().flatten() {
                let line = Arc::clone(&answering);
                // A caller that hangs up early is part of the test.
                thread::spawn(move || drop(line.answer(caller)));
            }
        });
        Ok(line)
    }

    /// Changes the list, and counts anew how often it was fetched.
    pub fn show(&self, list: Vec<u8>) {
        let mut state = self.lock();
        state.list = list;
        state.served = 0;
    }

    pub fn set_loss(&self, loss: Option<Loss>) {
        self.lock().loss = loss;
    }

    #[must_use]
    pub fn served(&self) -> u32 {
        self.lock().served
    }

    #[must_use]
    pub fn broken(&self) -> u32 {
        self.lock().broken
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn answer(&self, mut caller: TcpStream) -> io::Result<()> {
        let loss = self.lock().loss;
        match loss {
            None => {
                self.write_response()?;
                self.connect(&caller, u64::MAX)?;
                self.lock().served += 1;
                return Ok(());
            }
            Some(Loss::Refused) => caller.shutdown(Shutdown::Both)?,
            Some(Loss::Silent) => {
                caller.set_read_timeout(Some(LONGEST_SILENCE))?;
                while caller.read(&mut [0; 1024])? > 0 {}
            }
            Some(Loss::CutOff) => {
                self.write_response()?;
                self.connect(&caller, BYTES_BEFORE_CUT)?;
            }
        }
        self.lock().broken += 1;
        Ok(())
    }

    fn write_response(&self) -> io::Result<()> {
        let list = self.lock().list.clone();
        let date = Timestamp::now().strftime("%a, %d %b %Y %H:%M:%S GMT").to_string();
        let mut response = fs::File::create(&self.file)?;
        write!(
            response,
            "HTTP/1.1 200 OK\r\nDate: {date}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
            list.len()
        )?;
        response.write_all(&list)
    }

    /// Passes everything on, and hangs up after `at_most` bytes for the caller.
    fn connect(&self, caller: &TcpStream, at_most: u64) -> io::Result<()> {
        let server = TcpStream::connect(self.server)?;
        let (mut from_caller, mut to_server) = (caller.try_clone()?, server.try_clone()?);
        thread::spawn(move || {
            let _ = io::copy(&mut from_caller, &mut to_server);
            let _ = to_server.shutdown(Shutdown::Write);
        });
        let mut to_caller = caller;
        let passed = io::copy(&mut (&server).take(at_most), &mut to_caller);
        let _ = caller.shutdown(Shutdown::Both);
        let _ = server.shutdown(Shutdown::Both);
        passed.map(drop)
    }
}
