//! Live traffic: counters fed by the host's usage records, held in memory only.
//!
//! A record also carries client and upstream keys, login file names, session ids
//! and error text. Only the fields of [`Record`] are read; nothing else is kept.
//! Its trace ids are used to join the levels of nested routers, see [`crate::chains`].

use crate::chains::{Call, Chains};
use crate::yaml;
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde::de::IgnoredAny;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::{BTreeMap, VecDeque};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock};
use std::time::Instant;

/// One counter per minute is kept, this many at most.
pub const MINUTES: u64 = 60;
/// Distinct connections kept at once.
pub const MAX_ROWS: usize = 1024;
/// Longer names are not a model or provider anyone configured.
const MAX_NAME: usize = 200;

#[derive(Debug, Serialize)]
pub struct Report {
    pub enabled: bool,
    pub minutes: u64,
    /// How long counting has been going on, at most the window asked for.
    pub seconds: u64,
    /// Records left out because the table was full.
    pub dropped: u64,
    pub rows: Vec<Count>,
    /// The same calls again, told apart by the name each chain started with.
    pub chains: Vec<Chained>,
}

/// One connection's calls from the chains that started with one name.
#[derive(Debug, Serialize)]
pub struct Chained {
    /// The name the client asked for, as far as the records say.
    pub start: String,
    /// Nothing can still turn out to have called `start`.
    pub settled: bool,
    /// False when another call may have made the first request: `start` may then not
    /// be what the client asked for. Only matters for a name that routers call.
    pub sure: bool,
    #[serde(flatten)]
    pub count: Count,
}

/// One connection as far as a record can tell it apart.
#[derive(Debug, Serialize)]
pub struct Count {
    pub provider: String,
    pub oauth: bool,
    /// The name that was asked for, lower-case and without a thinking suffix.
    pub alias: String,
    /// The model it was sent to, likewise.
    pub model: String,
    pub ok: u64,
    pub failed: u64,
    /// Average duration of the successful ones.
    pub latency_ms: Option<u64>,
    /// HTTP status of the most recent failure in the window, 0 if unknown.
    pub last_status: u16,
    /// Calls that were answered without naming a request they made. Only in
    /// `rows`: on a connection back into the proxy it means the host gives no link.
    #[serde(skip_serializing_if = "is_zero")]
    pub unlinked: u64,
}

fn is_zero(n: &u64) -> bool {
    *n == 0
}

#[derive(Debug, Default)]
pub struct Store {
    on: bool,
    /// When counting started or was last cleared.
    since: u64,
    dropped: u64,
    /// The minute the table was last swept for quiet rows.
    swept: u64,
    rows: BTreeMap<Arc<Key>, VecDeque<Slot>>,
    chains: Chains,
}

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) struct Key {
    provider: String,
    oauth: bool,
    pub(crate) alias: String,
    pub(crate) model: String,
}

#[derive(Debug, Default, Clone)]
pub(crate) struct Slot {
    pub(crate) minute: u64,
    pub(crate) ok: u64,
    pub(crate) failed: u64,
    pub(crate) latency_ms: u64,
    pub(crate) last_status: u16,
    pub(crate) unlinked: u64,
}

impl Slot {
    /// An empty counter for `minute`.
    pub(crate) fn at(minute: u64) -> Slot {
        Slot {
            minute,
            ..Slot::default()
        }
    }

    /// One call.
    pub(crate) fn of(minute: u64, failed: bool, status: u16, latency_ms: u64) -> Slot {
        Slot {
            minute,
            ok: u64::from(!failed),
            failed: u64::from(failed),
            latency_ms: if failed { 0 } else { latency_ms },
            last_status: if failed { status } else { 0 },
            unlinked: 0,
        }
    }

    /// Add later calls; the minute stays.
    pub(crate) fn add(&mut self, other: &Slot) {
        self.ok += other.ok;
        self.failed += other.failed;
        self.latency_ms += other.latency_ms;
        self.unlinked += other.unlinked;
        if other.failed > 0 {
            self.last_status = other.last_status;
        }
    }

    fn count(&self, key: &Key) -> Count {
        Count {
            provider: key.provider.clone(),
            oauth: key.oauth,
            alias: key.alias.clone(),
            model: key.model.clone(),
            ok: self.ok,
            failed: self.failed,
            latency_ms: self.latency_ms.checked_div(self.ok),
            last_status: self.last_status,
            unlinked: self.unlinked,
        }
    }
}

/// The calls of the minutes after `minute - minutes`.
fn window<'a>(slots: impl IntoIterator<Item = &'a Slot>, minutes: u64, minute: u64) -> Slot {
    let mut total = Slot::default();
    for slot in slots.into_iter().filter(|s| s.minute + minutes > minute) {
        total.add(slot);
    }
    total
}

/// The part of the host's `pluginapi.UsageRecord` that is read. Its other fields
/// are skipped by the parser and never reach memory that outlives the call.
#[derive(Default, Deserialize)]
#[serde(default, rename_all = "PascalCase")]
struct Record {
    provider: String,
    auth_type: String,
    alias: String,
    model: String,
    failed: bool,
    /// Nanoseconds.
    latency: i64,
    failure: Failure,
    generate: Option<bool>,
    #[serde(rename = "TraceID")]
    trace_id: String,
    response_headers: Option<Headers>,
}

/// The one reply header that is read.
#[derive(Default, Deserialize)]
#[serde(default)]
struct Headers {
    #[serde(rename = "X-Cpa-Trace-Id")]
    trace: Option<Vec<String>>,
    /// Only whether there was any.
    #[serde(flatten)]
    others: BTreeMap<String, IgnoredAny>,
}

impl Record {
    /// The request this call made of a proxy, from the `time-credential-trace` id
    /// in its reply.
    fn child(&self) -> Option<&str> {
        let id = self.response_headers.as_ref()?.trace.as_ref()?.first()?;
        id.splitn(3, '-').nth(2).filter(|t| !t.is_empty())
    }

    /// No reply came back to read headers from: cancelled, or the connection broke.
    fn unheard(&self) -> bool {
        self.response_headers
            .as_ref()
            .is_none_or(|h| h.trace.is_none() && h.others.is_empty())
    }
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "PascalCase")]
struct Failure {
    status_code: i64,
}

/// A model name as the config writes it: no case, no thinking suffix such as `(high)`.
fn name(raw: &str) -> String {
    let raw = raw.trim();
    let bare = match raw.strip_suffix(')').and_then(|r| r.rsplit_once('(')) {
        Some((head, _)) => head.trim_end(),
        None => raw,
    };
    bare.to_lowercase()
}

impl Store {
    pub const fn new() -> Self {
        Store {
            on: false,
            since: 0,
            dropped: 0,
            swept: 0,
            rows: BTreeMap::new(),
            chains: Chains::new(),
        }
    }

    /// Hosts call this on every config change: what was counted stays while it is on.
    pub fn configure(&mut self, on: bool, now: u64) {
        if on == self.on {
            return;
        }
        self.clear(now);
        self.on = on;
    }

    pub fn enabled(&self) -> bool {
        self.on
    }

    pub fn clear(&mut self, now: u64) {
        self.rows.clear();
        self.chains.clear(now);
        self.dropped = 0;
        self.swept = 0;
        self.since = now;
    }

    pub fn record(&mut self, raw: &[u8], now: u64) {
        if !self.on {
            return;
        }
        let Ok(record) = serde_json::from_slice::<Record>(raw) else {
            return;
        };
        // A connection warm-up asks for no answer: not counted, but a request it made
        // through a router is its own, not a client's.
        let warm_up = record.generate == Some(false);
        if record.provider.is_empty()
            || record.model.is_empty()
            || warm_up && record.child().is_none()
        {
            return;
        }
        let model = name(&record.model);
        let alias = match name(&record.alias) {
            a if a.is_empty() => model.clone(),
            a => a,
        };
        let key = Key {
            provider: record.provider.trim().to_lowercase(),
            oauth: record.auth_type.trim() != "apikey",
            alias,
            model,
        };
        if [&key.provider, &key.alias, &key.model]
            .iter()
            .any(|s| s.len() > MAX_NAME)
        {
            self.dropped += 1;
            self.chains.doubt(now);
            return;
        }
        let minute = now / 60;
        if self.rows.len() >= MAX_ROWS && !self.rows.contains_key(&key) {
            // Sweeping once a minute keeps a flood of new names cheap.
            if self.swept != minute {
                self.swept = minute;
                self.rows
                    .retain(|_, slots| slots.back().is_some_and(|s| s.minute + MINUTES > minute));
            }
            if self.rows.len() >= MAX_ROWS {
                self.dropped += 1;
                self.chains.doubt(now);
                return;
            }
        }
        // The chains count under the same copy of the names as the totals.
        let key = match self.rows.get_key_value(&key) {
            Some((held, _)) => held.clone(),
            None => Arc::new(key),
        };
        let status = u16::try_from(record.failure.status_code).unwrap_or(0);
        let latency_ms = u64::try_from(record.latency).unwrap_or(0) / 1_000_000;
        self.chains.add(
            &Call {
                trace: record.trace_id.trim(),
                child: record.child(),
                key: &key,
                counted: !warm_up,
                failed: record.failed,
                status,
                latency_ms,
                unheard: record.unheard(),
            },
            now,
        );
        if warm_up {
            return;
        }
        let slots = self.rows.entry(key).or_default();
        while slots.front().is_some_and(|s| s.minute + MINUTES <= minute) {
            slots.pop_front();
        }
        if slots.back().is_none_or(|s| s.minute != minute) {
            slots.push_back(Slot {
                minute,
                ..Slot::default()
            });
        }
        if let Some(slot) = slots.back_mut() {
            let mut call = Slot::of(minute, record.failed, status, latency_ms);
            // A refusal with no id made no request: only an answer must have made one.
            call.unlinked =
                u64::from(!record.failed && record.child().is_none() && !record.unheard());
            slot.add(&call);
        }
    }

    /// Totals of the current minute and the `minutes - 1` before it.
    pub fn report(&self, minutes: u64, now: u64) -> Report {
        let minutes = minutes.clamp(1, MINUTES);
        let minute = now / 60;
        let rows = self.rows.iter().filter_map(|(key, slots)| {
            let total = window(slots, minutes, minute);
            (total.ok + total.failed > 0).then(|| total.count(key))
        });
        let mut chains: BTreeMap<(&str, bool, bool, &Key), Slot> = BTreeMap::new();
        self.chains.totals(now, |t, slot| {
            if slot.minute + minutes > minute {
                chains
                    .entry((t.start, t.settled, t.sure, t.key))
                    .or_default()
                    .add(slot);
            }
        });
        Report {
            enabled: self.on,
            minutes,
            seconds: now.saturating_sub(self.since).min(minutes * 60),
            dropped: self.dropped,
            rows: rows.collect(),
            chains: chains
                .into_iter()
                .map(|((start, settled, sure, key), mut total)| {
                    // Only the totals need to say this.
                    total.unlinked = 0;
                    Chained {
                        start: start.to_owned(),
                        settled,
                        sure,
                        count: total.count(key),
                    }
                })
                .collect(),
        }
    }

    #[cfg(test)]
    fn longest_row(&self) -> usize {
        self.rows.values().map(VecDeque::len).max().unwrap_or(0)
    }
}

/* ---- the one store of the process, as the plugin ABI uses it ---- */

static STORE: Mutex<Store> = Mutex::new(Store::new());

/// The counters and the seconds since this library was first used, read under the
/// lock so that time never runs backwards inside them.
fn counters() -> (MutexGuard<'static, Store>, u64) {
    static START: OnceLock<Instant> = OnceLock::new();
    let store = STORE
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    (store, START.get_or_init(Instant::now).elapsed().as_secs())
}

/// The base64 field the host puts bytes in.
fn bytes(message: &Value, field: &str) -> Vec<u8> {
    message
        .get(field)
        .and_then(Value::as_str)
        .and_then(|b| STANDARD.decode(b).ok())
        .unwrap_or_default()
}

/// `traffic: true` in this plugin's own config section, and nothing else, opts in.
/// Applies it and says whether records are wanted.
pub fn register(request: &[u8]) -> bool {
    let request: Value = serde_json::from_slice(request).unwrap_or_default();
    let on = String::from_utf8(bytes(&request, "config_yaml"))
        .ok()
        .and_then(|s| yaml::parse(&s).ok())
        .is_some_and(|config| config.flag("traffic"));
    let (mut store, now) = counters();
    store.configure(on, now);
    on
}

/// How the setting shows in the host's plugin settings.
pub fn config_field() -> Value {
    json!({
        "Name": "traffic",
        "Type": "boolean",
        "Description": "Live traffic: count calls, errors and time per connection. Counters only, in memory. Off by default.",
    })
}

/// A usage record from the host.
pub fn usage(record: &[u8]) {
    let (mut store, now) = counters();
    store.record(record, now);
}

/// The traffic route: the last `minutes`, after forgetting them if asked to.
pub fn answer(request: &Value) -> Value {
    let asked: Value = serde_json::from_slice(&bytes(request, "Body")).unwrap_or_default();
    let (mut store, now) = counters();
    if asked["clear"] == true {
        store.clear(now);
    }
    // Ids are forgotten when their time is up, also when no new record comes.
    store.chains.sweep(now);
    json!(store.report(asked["minutes"].as_u64().unwrap_or(15), now))
}

pub fn forget() {
    let (mut store, now) = counters();
    store.configure(false, now);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chains::{FORGET, HOLD, HOLD_FAILED, MAX_LINKS, MAX_MADE, MAX_OPEN, MAX_PARTS};
    use serde_json::{Value, json};

    fn usage(provider: &str, alias: &str, model: &str, failed: bool, ms: u64) -> Value {
        json!({
            "Provider": provider, "AuthType": "apikey", "Alias": alias, "Model": model,
            "Failed": failed, "Latency": ms * 1_000_000,
            "Failure": {"StatusCode": if failed { 429 } else { 0 }, "Body": ""},
        })
    }

    fn put(store: &mut Store, record: &Value, now: u64) {
        store.record(record.to_string().as_bytes(), now);
    }

    fn on() -> Store {
        let mut store = Store::new();
        store.configure(true, 0);
        store
    }

    #[test]
    fn off_records_nothing() {
        let mut store = Store::new();
        put(&mut store, &usage("p", "a", "m", false, 1), 1);
        store.configure(true, 2);
        assert!(store.report(60, 3).rows.is_empty());
    }

    #[test]
    fn counts_each_connection() {
        let mut store = on();
        put(&mut store, &usage("Hub", "Router-A", "m1", false, 100), 1);
        put(
            &mut store,
            &usage("hub", "router-a(high)", "M1", false, 300),
            2,
        );
        put(&mut store, &usage("hub", "router-a", "m1", true, 5), 3);
        put(&mut store, &usage("hub", "router-a", "m2", false, 50), 4);
        let report = store.report(15, 5);
        assert!(report.enabled);
        assert_eq!(report.seconds, 5);
        let [one, two] = &report.rows[..] else {
            panic!("{:?}", report.rows)
        };
        assert_eq!(
            (&*one.provider, &*one.alias, &*one.model, one.oauth),
            ("hub", "router-a", "m1", false)
        );
        assert_eq!((one.ok, one.failed, one.last_status), (2, 1, 429));
        // Failures often return at once; they would only flatter the average.
        assert_eq!(one.latency_ms, Some(200));
        assert_eq!((&*two.model, two.ok, two.failed), ("m2", 1, 0));
    }

    #[test]
    fn a_login_and_an_api_key_of_one_provider_stay_apart() {
        let mut store = on();
        let mut login = usage("claude", "a", "m", false, 1);
        login["AuthType"] = "oauth".into();
        put(&mut store, &login, 1);
        put(&mut store, &usage("claude", "a", "m", false, 1), 1);
        let rows = store.report(5, 2).rows;
        assert_eq!(rows.len(), 2);
        assert_eq!(rows.iter().filter(|r| r.oauth).count(), 1);
    }

    #[test]
    fn keeps_nothing_secret() {
        let mut store = on();
        let mut record = usage("hub", "router-a(SECRET)", "m", true, 1);
        for field in [
            "APIKey",
            "Source",
            "AuthID",
            "AuthIndex",
            "AccountID",
            "BaseURL",
            "SessionID",
            "RequestID",
            "TraceID",
            "Prompt",
        ] {
            record[field] = "SECRET someone@example.com".into();
        }
        record["Failure"]["Body"] = "SECRET".into();
        record["ResponseHeaders"] = json!({"Set-Cookie": ["SECRET"]});
        put(&mut store, &record, 1);
        assert_eq!(store.report(5, 2).rows.len(), 1);
        let kept = format!("{store:?}{}", json!(store.report(5, 2)));
        for secret in ["SECRET", "secret", "example.com"] {
            assert!(!kept.contains(secret), "{kept}");
        }
    }

    #[test]
    fn only_the_window_counts() {
        let mut store = on();
        put(&mut store, &usage("p", "old", "m", false, 1), 10);
        put(&mut store, &usage("p", "new", "m", false, 1), 600);
        let aliases = |minutes, now| {
            let rows = store.report(minutes, now).rows;
            rows.into_iter().map(|r| r.alias).collect::<Vec<_>>()
        };
        assert_eq!(aliases(5, 610), ["new"]);
        assert_eq!(aliases(60, 610), ["new", "old"]);
        assert!(aliases(60, 8000).is_empty());
        assert_eq!(store.report(5, 610).seconds, 300);
        assert_eq!(store.report(999, 610).minutes, MINUTES);
        assert_eq!(store.report(0, 610).minutes, 1);
    }

    #[test]
    fn memory_is_bounded() {
        let mut store = on();
        for i in 0..MAX_ROWS * 3 {
            put(
                &mut store,
                &usage("p", &format!("r{i}"), "m", false, 1),
                i as u64 % 60,
            );
        }
        put(
            &mut store,
            &usage("p", &"x".repeat(10_000), "m", false, 1),
            1,
        );
        let report = store.report(60, 60);
        assert_eq!(report.rows.len(), MAX_ROWS);
        assert_eq!(report.dropped, MAX_ROWS as u64 * 2 + 1);
        // A row never outgrows the window, and rows gone quiet make room.
        for minute in 0..500 {
            put(&mut store, &usage("p", "r0", "m", false, 1), minute * 60);
        }
        assert_eq!(store.longest_row(), MINUTES as usize);
        put(&mut store, &usage("p", "later", "m", false, 1), 500 * 60);
        let rows = store.report(60, 500 * 60).rows;
        assert_eq!(rows.len(), 2);
    }

    #[test]
    fn switching_off_or_clearing_forgets() {
        let mut store = on();
        put(&mut store, &usage("p", "a", "m", false, 1), 1);
        // Hosts reconfigure on every config change.
        store.configure(true, 2);
        assert_eq!(store.report(5, 3).rows.len(), 1);
        store.clear(4);
        assert!(store.report(5, 5).rows.is_empty());
        assert_eq!(store.report(5, 6).seconds, 2);
        put(&mut store, &usage("p", "a", "m", false, 1), 7);
        store.configure(false, 8);
        store.configure(true, 9);
        assert!(store.report(5, 10).rows.is_empty());
    }

    #[test]
    fn ignores_what_is_not_a_generation() {
        let mut store = on();
        let mut prewarm = usage("p", "a", "m", false, 1);
        prewarm["Generate"] = false.into();
        put(&mut store, &prewarm, 1);
        store.record(b"not json", 1);
        store.record(b"{}", 1);
        assert!(store.report(5, 2).rows.is_empty());
    }

    /* ---- which name a chain started with ---- */

    /// A record of one level: `trace` asked for `alias` and `provider` was sent `model`.
    /// `child` is the request that made, named in the reply headers.
    fn level(trace: &str, alias: &str, model: &str, child: Option<&str>) -> Value {
        let mut record = usage("hub", alias, model, false, 100);
        record["TraceID"] = trace.into();
        record["ResponseHeaders"] = match child {
            Some(child) => {
                json!({"Content-Type": ["x"], "X-Cpa-Trace-Id": [format!("20260101000000-ab-{child}")]})
            }
            None => json!({"Content-Type": ["x"]}),
        };
        record
    }

    fn failed(mut record: Value) -> Value {
        record["Failed"] = true.into();
        record["Failure"]["StatusCode"] = 500.into();
        record
    }

    /// (start, alias, model, ok, failed, settled, sure)
    type Line = (String, String, String, u64, u64, bool, bool);
    fn chains(store: &Store, now: u64) -> Vec<Line> {
        let lines = store.report(15, now).chains.into_iter();
        lines
            .map(|c| {
                let n = c.count;
                (c.start, n.alias, n.model, n.ok, n.failed, c.settled, c.sure)
            })
            .collect()
    }
    fn line(start: &str, alias: &str, model: &str, ok: u64, failed: u64) -> Line {
        let s = str::to_owned;
        (s(start), s(alias), s(model), ok, failed, true, true)
    }

    #[test]
    fn each_chain_keeps_to_the_name_it_started_with() {
        let mut store = on();
        // Two identical calls at once, children finishing first, interleaved.
        for record in [
            level("leaf-1", "leaf", "real", None),
            level("leaf-2", "leaf", "real", None),
            level("mid-2", "mid", "leaf", Some("leaf-2")),
            level("mid-1", "mid", "leaf", Some("leaf-1")),
            level("top-1", "top-a", "mid", Some("mid-1")),
            level("top-2", "top-b", "mid", Some("mid-2")),
        ] {
            put(&mut store, &record, 10);
        }
        assert_eq!(
            chains(&store, 10 + HOLD),
            [
                line("top-a", "leaf", "real", 1, 0),
                line("top-a", "mid", "leaf", 1, 0),
                line("top-a", "top-a", "mid", 1, 0),
                line("top-b", "leaf", "real", 1, 0),
                line("top-b", "mid", "leaf", 1, 0),
                line("top-b", "top-b", "mid", 1, 0),
            ]
        );
        // The totals are what they were.
        let rows = store.report(15, 10 + HOLD).rows;
        assert_eq!(rows.len(), 4);
        assert_eq!(rows.iter().map(|r| r.ok + r.failed).sum::<u64>(), 6);
    }

    #[test]
    fn retries_and_backups_stay_with_their_chain() {
        let mut store = on();
        for record in [
            failed(level("bad", "flaky", "m-bad", None)),
            failed(level("mid", "mid", "flaky", Some("bad"))),
            level("good", "spare", "m-good", None),
            level("mid", "mid", "spare", Some("good")),
            level("top", "top-a", "mid", Some("mid")),
        ] {
            put(&mut store, &record, 10);
        }
        let got = chains(&store, 10 + HOLD);
        assert!(got.iter().all(|l| l.0 == "top-a" && l.6), "{got:?}");
        assert_eq!(got.len(), 5);
        assert_eq!(got.iter().map(|l| l.4).sum::<u64>(), 2);
    }

    #[test]
    fn a_direct_call_is_one_only_once_no_caller_can_come() {
        let mut store = on();
        put(&mut store, &level("leaf", "leaf", "real", None), 10);
        put(&mut store, &level("mid", "mid", "leaf", Some("leaf")), 10);
        let waiting = chains(&store, 10 + HOLD - 1);
        assert!(waiting.iter().all(|l| l.0 == "mid" && !l.5), "{waiting:?}");
        assert!(chains(&store, 10 + HOLD).iter().all(|l| l.5 && l.6));
        // A caller that reads slowly is still matched, until the ids are forgotten.
        put(
            &mut store,
            &level("top", "top-a", "mid", Some("mid")),
            10 + HOLD + 5,
        );
        assert!(
            chains(&store, 10 + 2 * HOLD + 5)
                .iter()
                .all(|l| l.0 == "top-a")
        );
        store.chains.sweep(10 + HOLD + 5 + FORGET);
        assert_eq!(store.chains.held(), (0, 0));
        assert!(chains(&store, 300).iter().all(|l| l.0 == "top-a" && l.5));
    }

    #[test]
    fn a_level_still_failing_waits_longer_for_the_next_attempt() {
        let mut store = on();
        put(&mut store, &failed(level("mid", "mid", "flaky", None)), 10);
        assert!(!chains(&store, 10 + HOLD_FAILED - 1)[0].5);
        // Even then nothing shows that no other attempt is running, so no caller
        // can be ruled out: a backup that answers much later still has one.
        let after = &chains(&store, 10 + HOLD_FAILED)[0];
        assert!(after.5 && !after.6);
    }

    #[test]
    fn a_call_given_up_waits_for_no_other_attempt() {
        let mut store = on();
        let mut record = failed(level("mid", "mid", "m-hang", None));
        record["Failure"]["StatusCode"] = 499.into();
        put(&mut store, &record, 10);
        assert!(chains(&store, 10 + HOLD)[0].5);
    }

    #[test]
    fn a_call_that_heard_nothing_back_leaves_its_requests_unsure() {
        let mut store = on();
        // The client gave up: neither level got a reply, so nothing joins them.
        let mut top = level("top", "top-a", "mid", None);
        top["Latency"] = 5_000_000_000u64.into();
        top["ResponseHeaders"] = Value::Null;
        let mut mid = level("mid", "mid", "m-hang", None);
        mid["Latency"] = 5_000_000_000u64.into();
        mid["ResponseHeaders"] = Value::Null;
        put(&mut store, &top, 100);
        put(&mut store, &mid, 100);
        // Another router's direct call, begun later, is not touched by it.
        put(&mut store, &level("late", "mid", "leaf", None), 200);
        let got = chains(&store, 200 + HOLD_FAILED);
        let sure: Vec<_> = got
            .iter()
            .map(|l| (l.0.as_str(), l.2.as_str(), l.6))
            .collect();
        assert_eq!(
            sure,
            [
                ("mid", "m-hang", false),
                ("mid", "leaf", true),
                ("top-a", "mid", true)
            ]
        );
    }

    #[test]
    fn one_connection_asking_for_two_names_is_two_requests() {
        let mut store = on();
        put(&mut store, &level("ws", "router-a", "m", None), 1);
        put(&mut store, &level("ws", "router-b", "m", None), 2);
        let starts: Vec<_> = chains(&store, 40).into_iter().map(|l| l.0).collect();
        assert_eq!(starts, ["router-a", "router-b"]);
    }

    #[test]
    fn a_long_lived_connection_is_not_forgotten_between_the_records_of_a_turn() {
        let mut store = on();
        put(&mut store, &level("ws", "top-a", "mid", Some("c1")), 0);
        put(&mut store, &level("c1", "mid", "real", None), 0);
        // The caller's record first, and the clock moves on before the other one.
        put(
            &mut store,
            &level("ws", "top-a", "mid", Some("c2")),
            FORGET - 1,
        );
        put(&mut store, &level("c2", "mid", "real", None), FORGET);
        let got = chains(&store, FORGET + HOLD);
        assert!(got.iter().all(|l| l.0 == "top-a"), "{got:?}");
    }

    #[test]
    fn a_busy_long_lived_connection_loses_no_call() {
        let mut store = on();
        // A turn every second for ten minutes, to a different member each time.
        for now in 0..600 {
            let child = format!("c{now}");
            let member = format!("m{}", now % (MAX_PARTS as u64));
            put(&mut store, &level(&child, "mid", &member, None), now);
            put(&mut store, &level("ws", "top-a", "mid", Some(&child)), now);
        }
        let got = chains(&store, 600);
        assert!(got.iter().all(|l| l.0 == "top-a"), "{got:?}");
        let counted: u64 = store
            .report(15, 600)
            .chains
            .iter()
            .map(|c| c.count.ok)
            .sum();
        assert_eq!(counted, 1200);
    }

    #[test]
    fn a_request_a_warm_up_made_is_not_taken_for_a_client_s() {
        let mut store = on();
        put(&mut store, &level("mid", "mid", "real", None), 10);
        let mut warm_up = level("top", "top-a", "mid", Some("mid"));
        warm_up["Generate"] = false.into();
        put(&mut store, &warm_up, 10);
        assert_eq!(
            chains(&store, 10 + HOLD),
            [line("top-a", "mid", "real", 1, 0)]
        );
        assert_eq!(store.report(15, 11).rows.len(), 1);
    }

    #[test]
    fn the_order_of_records_and_a_loop_do_not_matter() {
        let mut store = on();
        put(&mut store, &level("top", "top-a", "mid", Some("mid")), 1);
        put(&mut store, &level("mid", "mid", "leaf", Some("leaf")), 1);
        put(&mut store, &level("leaf", "leaf", "real", Some("top")), 1);
        let got = chains(&store, 40);
        assert!(got.iter().all(|l| l.0 == "top-a"), "{got:?}");
        assert_eq!(got.len(), 3);
    }

    #[test]
    fn without_a_link_from_the_host_the_totals_say_so() {
        let mut store = on();
        put(&mut store, &level("top", "top-a", "mid", None), 1);
        put(
            &mut store,
            &level("leaf", "leaf", "real", Some("elsewhere")),
            1,
        );
        // Refused before anything could serve it: no id, and no request either.
        put(&mut store, &failed(level("no", "other", "gone", None)), 1);
        let rows = store.report(15, 2).rows;
        let unlinked: Vec<_> = rows
            .iter()
            .map(|r| (r.alias.as_str(), r.unlinked))
            .collect();
        assert_eq!(unlinked, [("leaf", 0), ("other", 0), ("top-a", 1)]);
    }

    #[test]
    fn keeps_no_ids_and_nothing_after_the_hold() {
        let mut store = on();
        put(&mut store, &level("SECRET-child", "mid", "m", None), 1);
        put(
            &mut store,
            &level("SECRET-top", "top-a", "mid", Some("SECRET-child")),
            1,
        );
        for now in [2, 1000] {
            store.chains.sweep(now);
            let kept = format!("{store:?}{}", json!(store.report(60, now)));
            assert!(!kept.contains("SECRET"), "{kept}");
        }
        assert_eq!(store.chains.held(), (0, 0));
    }

    #[test]
    fn what_is_held_for_matching_is_bounded_and_evicted_callers_are_not_guessed() {
        let mut store = on();
        for i in 0..MAX_OPEN * 3 {
            let (top, mid) = (format!("t{i}"), format!("m{i}"));
            put(&mut store, &level(&mid, "mid", "real", None), 5);
            put(&mut store, &level(&top, "top-a", "mid", Some(&mid)), 5);
            let (open, links) = store.chains.held();
            assert!(open <= MAX_OPEN && links <= MAX_LINKS, "{open} {links}");
        }
        let total = |lines: &[Line]| lines.iter().map(|l| l.3).sum::<u64>();
        assert_eq!(total(&chains(&store, 5 + HOLD)), MAX_OPEN as u64 * 6);
        // Callers that have not arrived: what they made may be theirs.
        for i in 0..MAX_OPEN + 1 {
            put(
                &mut store,
                &level(&format!("w{i}"), "waiting", "real", None),
                50,
            );
        }
        let got = chains(&store, 50 + HOLD);
        let waiting = got.iter().filter(|l| l.0 == "waiting");
        let unsure: u64 = waiting.filter(|l| !l.6).map(|l| l.3).sum();
        assert!(unsure >= MAX_OPEN as u64 / 4, "{got:?}");
    }

    #[test]
    fn long_chains_keep_few_links_and_stay_together() {
        let mut store = on();
        // A loop between routers: thousands of levels, the deepest ending first.
        let count: u64 = 5_000;
        for i in (0..count).rev() {
            let child = (i + 1 < count).then(|| format!("l{}", i + 1));
            let record = level(&format!("l{i}"), "loop", "loop", child.as_deref());
            put(&mut store, &record, 1);
            assert!(store.chains.held().1 <= MAX_MADE);
        }
        // A websocket: every turn has the same trace id and makes its own request.
        for i in 0..MAX_MADE * 3 {
            let child = format!("turn-{i}");
            put(&mut store, &level(&child, "mid", "real", None), 2);
            put(&mut store, &level("ws", "top-a", "mid", Some(&child)), 2);
        }
        assert!(store.chains.held().1 <= MAX_MADE * 2);
        let got = chains(&store, 2 + HOLD);
        let turns = MAX_MADE as u64 * 3;
        assert_eq!(
            got,
            [
                line("loop", "loop", "loop", count, 0),
                line("top-a", "mid", "real", turns, 0),
                line("top-a", "top-a", "mid", turns, 0),
            ]
        );
    }

    #[test]
    fn clearing_forgets_the_chains_and_doubts_what_was_running() {
        let mut store = on();
        put(&mut store, &level("a", "mid", "m", None), 1);
        store.clear(100);
        assert!(chains(&store, 101).is_empty());
        // Began before the counts were cleared: its caller's record may be gone.
        let mut old = level("b", "mid", "m", None);
        old["Latency"] = 50_000_000_000u64.into();
        put(&mut store, &old, 120);
        assert!(!chains(&store, 200)[0].6);
    }
}
