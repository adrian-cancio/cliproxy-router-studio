//! Live traffic: counters fed by the host's usage records, held in memory only.
//!
//! A record also carries client and upstream keys, login file names, session ids
//! and error text. Only the fields of [`Record`] are read; nothing else is kept.

use crate::yaml;
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::{BTreeMap, VecDeque};
use std::sync::{Mutex, MutexGuard, OnceLock};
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
}

#[derive(Debug, Default)]
pub struct Store {
    on: bool,
    /// When counting started or was last cleared.
    since: u64,
    dropped: u64,
    /// The minute the table was last swept for quiet rows.
    swept: u64,
    rows: BTreeMap<Key, VecDeque<Slot>>,
}

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
struct Key {
    provider: String,
    oauth: bool,
    alias: String,
    model: String,
}

#[derive(Debug, Default)]
struct Slot {
    minute: u64,
    ok: u64,
    failed: u64,
    latency_ms: u64,
    last_status: u16,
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
        // A connection warm-up asks for no answer.
        if record.generate == Some(false) || record.provider.is_empty() || record.model.is_empty() {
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
                return;
            }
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
        let Some(slot) = slots.back_mut() else {
            return;
        };
        if record.failed {
            slot.failed += 1;
            slot.last_status = u16::try_from(record.failure.status_code).unwrap_or(0);
        } else {
            slot.ok += 1;
            slot.latency_ms += u64::try_from(record.latency).unwrap_or(0) / 1_000_000;
        }
    }

    /// Totals of the current minute and the `minutes - 1` before it.
    pub fn report(&self, minutes: u64, now: u64) -> Report {
        let minutes = minutes.clamp(1, MINUTES);
        let minute = now / 60;
        let rows = self.rows.iter().filter_map(|(key, slots)| {
            let mut total = Slot::default();
            for slot in slots.iter().filter(|s| s.minute + minutes > minute) {
                total.ok += slot.ok;
                total.failed += slot.failed;
                total.latency_ms += slot.latency_ms;
                if slot.failed > 0 {
                    total.last_status = slot.last_status;
                }
            }
            (total.ok + total.failed > 0).then(|| Count {
                provider: key.provider.clone(),
                oauth: key.oauth,
                alias: key.alias.clone(),
                model: key.model.clone(),
                ok: total.ok,
                failed: total.failed,
                latency_ms: total.latency_ms.checked_div(total.ok),
                last_status: total.last_status,
            })
        });
        Report {
            enabled: self.on,
            minutes,
            seconds: now.saturating_sub(self.since).min(minutes * 60),
            dropped: self.dropped,
            rows: rows.collect(),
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
    json!(store.report(asked["minutes"].as_u64().unwrap_or(15), now))
}

pub fn forget() {
    let (mut store, now) = counters();
    store.configure(false, now);
}

#[cfg(test)]
mod tests {
    use super::*;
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
}
