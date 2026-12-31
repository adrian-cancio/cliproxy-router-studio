//! Which name the chain of a usage record started with.
//!
//! Nested routers make one request, and one record, per level. The record of a call
//! that went back into the proxy carries, in its reply headers, the trace id of the
//! request it made (`X-CPA-TRACE-ID`), so records are joined on that and never on
//! guesses from time or tokens. Ids are kept only as hashes and only while a caller
//! may still be on its way; after that only starting names and counts remain.

use crate::traffic::{Key, MINUTES, Slot};
use std::collections::hash_map::RandomState;
use std::collections::{BTreeMap, VecDeque};
use std::hash::BuildHasher;
use std::sync::Arc;

/// The status the Go host reports when the client gave up: no next attempt follows.
const GIVEN_UP: u16 = 499;
/// Seconds after an answer before a request with no known caller is reported as
/// where its chain started. A caller's record comes as soon as it has read the
/// reply, well within a second when measured.
pub const HOLD: u64 = 30;
/// Seconds after an answer before the ids are forgotten: a caller that is later
/// than [`HOLD`], because its own client reads slowly, is still matched.
pub const FORGET: u64 = 120;
/// Seconds of silence while every attempt has failed: the next one may be running.
pub const HOLD_FAILED: u64 = 600;
/// Requests waiting at once, and links between them.
pub const MAX_OPEN: usize = 4096;
pub const MAX_LINKS: usize = 2 * MAX_OPEN;
/// Calls that ended without a reply, remembered at once.
const MAX_UNHEARD: usize = 1024;
/// Counters one waiting chain holds: one per connection and minute.
pub const MAX_PARTS: usize = 32;
/// Links one chain holds, the newest ones. Real nesting is a few levels, but a
/// client's websocket makes requests for hours and a loop between routers makes
/// thousands; what is linked longest ago has been heard from.
pub const MAX_MADE: usize = 64;
/// Rows of settled counts.
const MAX_SETTLED: usize = 4096;
/// The clock counts whole seconds.
const SLACK: u64 = 2;

/// A request: its trace id and the name it asked for, hashed. One websocket
/// connection has one trace id for requests that may ask for different names.
type Id = (u64, u64);
/// Where a settled count came from: the name the chain started with, and whether
/// that is certain.
type Origin = (String, bool);

/// A chain still waiting for a possible caller.
#[derive(Debug)]
struct Chain {
    /// The connection of its first request: its `alias` is the starting name.
    first: Arc<Key>,
    /// When that request began, was answered or given up, and was last heard of.
    began: u64,
    ended: Option<u64>,
    last: u64,
    /// The record had no trace id, so no caller could ever be matched.
    blind: bool,
    parts: Vec<(Arc<Key>, Slot)>,
    /// Traces of the requests linked to this one.
    made: VecDeque<u64>,
}

impl Chain {
    fn count(&mut self, key: &Arc<Key>, slot: &Slot) {
        let same = |(k, s): &&mut (Arc<Key>, Slot)| {
            s.minute == slot.minute && (Arc::ptr_eq(k, key) || k == key)
        };
        if let Some((_, into)) = self.parts.iter_mut().find(same) {
            into.add(slot);
        } else if self.parts.len() < MAX_PARTS {
            self.parts.push((key.clone(), slot.clone()));
        }
    }

    /// Waited long enough to take its first request for what a client sent.
    fn quiet(&self, now: u64) -> bool {
        match self.ended {
            Some(at) => now.saturating_sub(at) >= HOLD,
            None => now.saturating_sub(self.last) >= HOLD_FAILED,
        }
    }

    /// No caller can reasonably still come. A websocket adds turns to one chain, and
    /// the records of a turn may arrive outermost first: not between those.
    fn over(&self, now: u64) -> bool {
        match self.ended {
            Some(at) => now.saturating_sub(at) >= FORGET && now.saturating_sub(self.last) > SLACK,
            None => now.saturating_sub(self.last) >= HOLD_FAILED,
        }
    }
}

/// A call that got no reply: it may have made a request that nothing names.
#[derive(Debug)]
struct Unheard {
    request: Id,
    model: String,
    from: u64,
    to: u64,
}

/// What one record adds.
pub(crate) struct Call<'a> {
    pub trace: &'a str,
    /// The trace id of the request this call made, when it went back into a proxy.
    pub child: Option<&'a str>,
    /// No reply arrived, so a request may have been made that nothing names.
    pub unheard: bool,
    pub key: &'a Arc<Key>,
    /// Whether it counts as a call. A warm-up does not, but may make a request.
    pub counted: bool,
    pub failed: bool,
    pub status: u16,
    pub latency_ms: u64,
}

/// Counts of one connection for one starting name.
pub(crate) struct Total<'a> {
    pub start: &'a str,
    pub settled: bool,
    pub sure: bool,
    pub key: &'a Key,
}

#[derive(Debug, Default)]
pub(crate) struct Chains {
    hasher: Option<RandomState>,
    open: BTreeMap<Id, Chain>,
    /// The trace of a request, and the request that made it. That one is in `open`
    /// and itself has no known caller.
    links: BTreeMap<u64, Id>,
    unheard: VecDeque<Unheard>,
    settled: BTreeMap<(Origin, Arc<Key>), VecDeque<Slot>>,
    /// Chains that began before this may have lost their caller to a limit.
    doubt: u64,
    swept: u64,
    pruned: u64,
    unnamed: u64,
}

/// Add a minute's counts, keeping the minutes in order and within the window.
fn merge(into: &mut VecDeque<Slot>, from: &Slot) {
    let at = into.partition_point(|s| s.minute < from.minute);
    if into.get(at).is_none_or(|s| s.minute != from.minute) {
        into.insert(at, Slot::at(from.minute));
    }
    into[at].add(from);
    let newest = into.back().map_or(0, |s| s.minute);
    while into.front().is_some_and(|s| s.minute + MINUTES <= newest) {
        into.pop_front();
    }
}

impl Chains {
    pub const fn new() -> Self {
        Chains {
            hasher: None,
            open: BTreeMap::new(),
            links: BTreeMap::new(),
            unheard: VecDeque::new(),
            settled: BTreeMap::new(),
            doubt: 0,
            swept: 0,
            pruned: 0,
            unnamed: 0,
        }
    }

    pub fn clear(&mut self, now: u64) {
        *self = Chains::new();
        self.doubt = now;
    }

    /// A record that will not be added may have been some request's caller.
    pub fn doubt(&mut self, now: u64) {
        self.doubt = self.doubt.max(now + 1);
    }

    fn hash(&mut self, text: &str) -> u64 {
        self.hasher
            .get_or_insert_with(RandomState::new)
            .hash_one(text)
    }

    pub fn add(&mut self, call: &Call, now: u64) {
        self.sweep(now);
        let blind = call.trace.is_empty();
        let trace = if blind {
            self.unnamed += 1;
            self.unnamed
        } else {
            self.hash(call.trace)
        };
        let id = (trace, self.hash(&call.key.alias));
        let holder = self.links.get(&trace).copied().unwrap_or(id);
        let began = now.saturating_sub(call.latency_ms.div_ceil(1000));
        self.make_way(holder, now);
        let chain = self.open.entry(holder).or_insert_with(|| Chain {
            first: call.key.clone(),
            began,
            ended: None,
            last: now,
            blind,
            parts: Vec::new(),
            made: VecDeque::new(),
        });
        chain.last = now;
        // Only the first request's own attempts say what the client got.
        if holder == id {
            chain.began = chain.began.min(began);
            if !call.failed || call.status == GIVEN_UP {
                chain.ended.get_or_insert(now);
            }
        }
        let slot = Slot::of(now / 60, call.failed, call.status, call.latency_ms);
        if call.counted {
            chain.count(call.key, &slot);
        }
        if let Some(child) = call.child {
            let child = self.hash(child);
            if child != holder.0 && !self.links.contains_key(&child) {
                self.adopt(child, holder);
            }
        } else if call.unheard {
            self.unheard.push_back(Unheard {
                request: id,
                model: call.key.model.clone(),
                from: began,
                to: now,
            });
            if self.unheard.len() > MAX_UNHEARD
                && let Some(old) = self.unheard.pop_front()
            {
                self.doubt(old.to + SLACK);
            }
        }
        self.make_room(now);
    }

    /// The request with trace `child` was made by `holder`: all known of it, and of
    /// what it made, belongs there.
    fn adopt(&mut self, child: u64, holder: Id) {
        let found: Vec<Id> = self
            .open
            .range((child, 0)..=(child, u64::MAX))
            .map(|(&id, _)| id)
            .collect();
        let mut made = Vec::new();
        let mut parts = Vec::new();
        for id in found {
            if let Some(chain) = self.open.remove(&id) {
                made.extend(chain.made);
                parts.extend(chain.parts);
            }
        }
        // Newest last: what is below is older than the request just made.
        made.push(child);
        let Some(chain) = self.open.get_mut(&holder) else {
            return;
        };
        for (key, slot) in &parts {
            chain.count(key, slot);
        }
        for &trace in &made {
            self.links.insert(trace, holder);
        }
        chain.made.extend(made);
        while chain.made.len() > MAX_MADE
            && let Some(old) = chain.made.pop_front()
        {
            self.links.remove(&old);
        }
    }

    /// Whether nothing else can have made the first request of this chain. While
    /// every attempt has failed another may be running, however long it takes, and
    /// its caller's record only comes after that one.
    fn sure(&self, id: Id, chain: &Chain) -> bool {
        chain.ended.is_some()
            && !chain.blind
            && chain.began >= self.doubt
            && !self.unheard.iter().any(|u| {
                u.from <= chain.began + SLACK
                    && chain.began <= u.to + SLACK
                    && u.request != id
                    && u.model == chain.first.alias
            })
    }

    /// Forget a chain's ids and keep its counts. One that had not waited long
    /// enough may still have a caller, so where it started stays unknown.
    fn settle(&mut self, id: Id, now: u64) {
        let Some(chain) = self.open.remove(&id) else {
            return;
        };
        for trace in &chain.made {
            self.links.remove(trace);
        }
        let sure = chain.quiet(now) && self.sure(id, &chain);
        self.keep(&chain.first.alias, sure, chain.parts);
    }

    fn keep(&mut self, start: &str, sure: bool, parts: Vec<(Arc<Key>, Slot)>) {
        for (key, slot) in parts {
            let at = ((start.to_owned(), sure), key);
            // A full table keeps the totals only; the page counts these as unknown.
            if self.settled.len() < MAX_SETTLED || self.settled.contains_key(&at) {
                merge(self.settled.entry(at).or_default(), &slot);
            }
        }
    }

    /// A websocket makes one chain for as long as turns follow each other: once it
    /// is full and its start is settled, put its counters aside and go on.
    fn make_way(&mut self, id: Id, now: u64) {
        let full = |c: &Chain| c.parts.len() >= MAX_PARTS && c.quiet(now);
        if !self.open.get(&id).is_some_and(full) {
            return;
        }
        let Some(chain) = self.open.get_mut(&id) else {
            return;
        };
        let parts = std::mem::take(&mut chain.parts);
        let start = chain.first.alias.clone();
        let sure = self.open.get(&id).is_some_and(|c| self.sure(id, c));
        self.keep(&start, sure, parts);
    }

    /// Settle what has waited long enough, once a second at most.
    pub fn sweep(&mut self, now: u64) {
        if self.swept == now {
            return;
        }
        self.swept = now;
        let due: Vec<Id> = self
            .open
            .iter()
            .filter(|(_, c)| c.over(now))
            .map(|(&id, _)| id)
            .collect();
        for id in due {
            self.settle(id, now);
        }
        while self
            .unheard
            .front()
            .is_some_and(|u| u.to + 2 * HOLD_FAILED < now)
        {
            self.unheard.pop_front();
        }
        let minute = now / 60;
        if self.pruned != minute {
            self.pruned = minute;
            self.settled
                .retain(|_, slots| slots.back().is_some_and(|s| s.minute + MINUTES > minute));
        }
    }

    /// Too many at once: the longest silent quarter is forgotten early.
    fn make_room(&mut self, now: u64) {
        while self.open.len() > MAX_OPEN || self.links.len() > MAX_LINKS {
            let mut oldest: Vec<(u64, Id)> =
                self.open.iter().map(|(&id, c)| (c.last, id)).collect();
            oldest.sort_unstable();
            let some = (oldest.len() / 4).max(1);
            for (last, id) in oldest.into_iter().take(some) {
                // A record still on its way from below follows within moments;
                // after that, forgetting the ids loses no link downwards.
                let ended = self.open.get(&id).is_some_and(|c| c.ended.is_some());
                if !ended || now.saturating_sub(last) < HOLD / 6 {
                    self.doubt(now);
                }
                self.settle(id, now);
            }
        }
    }

    /// Every counter, with where it started as far as is known at `now`.
    pub fn totals<'a>(&'a self, now: u64, mut each: impl FnMut(Total<'a>, &'a Slot)) {
        for (((start, sure), key), slots) in &self.settled {
            for slot in slots {
                let total = Total {
                    start,
                    settled: true,
                    sure: *sure,
                    key,
                };
                each(total, slot);
            }
        }
        for (&id, chain) in &self.open {
            let (settled, sure) = (chain.quiet(now), self.sure(id, chain));
            for (key, slot) in &chain.parts {
                let total = Total {
                    start: &chain.first.alias,
                    settled,
                    sure,
                    key,
                };
                each(total, slot);
            }
        }
    }

    /// Ids still held: waiting requests and links.
    #[cfg(test)]
    pub fn held(&self) -> (usize, usize) {
        (self.open.len(), self.links.len())
    }
}
