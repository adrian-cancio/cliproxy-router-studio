//! The router tree and its warnings, derived from the config and from what the proxy
//! says its logins offer. Nothing here depends on particular router or group names.

use crate::config::{self, ListRef};
use crate::yaml::{Node, Text};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

/// What the page learned from the management API.
#[derive(Debug, Default, Clone, Deserialize)]
pub struct Inventory {
    /// OAuth logins and the models each one offers.
    #[serde(default)]
    pub files: Vec<AuthFile>,
    /// Built-in model catalog per channel.
    #[serde(default)]
    pub catalogs: BTreeMap<String, Vec<String>>,
}

#[derive(Debug, Default, Clone, Deserialize)]
pub struct AuthFile {
    #[serde(default)]
    pub provider: String,
    #[serde(default)]
    pub disabled: bool,
    /// The login's own priority; 0 unless its file sets one.
    #[serde(default)]
    pub priority: i64,
    #[serde(default)]
    pub models: Vec<String>,
}

/// Where the page was loaded from, to recognise groups that point at this proxy.
#[derive(Debug, Default, Clone, Deserialize)]
pub struct Origin {
    #[serde(default)]
    pub host: String,
    #[serde(default)]
    pub port: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Group {
    pub index: usize,
    pub name: String,
    pub base_url: String,
    pub points_here: bool,
    /// Names asked as `prefix/name` reach this group too.
    pub prefix: String,
    pub disabled: bool,
    pub priority: i64,
    /// False when the group is written in a style this editor cannot change.
    pub editable: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct Member {
    pub name: String,
    pub list: ListRef,
    pub enabled: bool,
    /// `ok`, `router`, `cannot-answer`, `upstream`, `unavailable`,
    /// `provider-disabled`, `disabled` (switched off by the user) or `ignored`.
    pub status: &'static str,
    /// The member names another router through this proxy.
    pub router: bool,
    /// Why a `cannot-answer` member cannot: `router-off`, `provider-off`,
    /// `no-provider`, `loop`, `empty` or `mixed`.
    pub reason: &'static str,
    pub priority: i64,
    pub sources: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Router {
    pub name: String,
    pub enabled: bool,
    pub usable: usize,
    /// Why no member can answer (same values as [`Member::reason`]), else empty.
    pub reason: &'static str,
    pub in_cycle: bool,
    pub members: Vec<Member>,
    /// For a router with no members: the list its name is kept in.
    pub home: Option<ListRef>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Available {
    pub name: String,
    pub router: bool,
    pub sources: Vec<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct Warning {
    pub code: &'static str,
    pub router: String,
    pub member: String,
}

#[derive(Debug, Default, Clone, Serialize)]
pub struct Settings {
    pub port: String,
    pub strategy: String,
    pub session_affinity: bool,
    pub session_affinity_ttl: String,
    pub force_model_prefix: bool,
    /// How many credentials one request may try; 0 is no limit.
    pub max_retry_credentials: i64,
    /// This plugin's own `traffic` switch, as the config has it.
    pub traffic: bool,
}

#[derive(Debug, Serialize)]
pub struct View {
    pub routers: Vec<Router>,
    pub groups: Vec<Group>,
    pub available: Vec<Available>,
    pub warnings: Vec<Warning>,
    pub settings: Settings,
    pub channels: Vec<String>,
}

#[derive(Default)]
struct Sources(BTreeMap<String, (String, BTreeMap<String, bool>)>);

impl Sources {
    /// Record that `label` serves `name`; `enabled` wins over a disabled duplicate.
    fn add(&mut self, name: &str, label: &str, enabled: bool) {
        if name.is_empty() {
            return;
        }
        let slot = self
            .0
            .entry(name.to_lowercase())
            .or_insert_with(|| (name.to_owned(), BTreeMap::new()));
        *slot.1.entry(label.to_owned()).or_default() |= enabled;
    }

    fn state(&self, name: &str) -> Option<bool> {
        self.0
            .get(&name.to_lowercase())
            .map(|(_, l)| l.values().any(|on| *on))
    }

    fn labels(&self, name: &str) -> Vec<String> {
        self.0
            .get(&name.to_lowercase())
            .map_or_else(Vec::new, |(_, l)| l.keys().cloned().collect())
    }
}

/// `host[:port]` of a URL without scheme, userinfo, path or query.
fn authority(url: &str) -> (String, String) {
    let (scheme, rest) = url.split_once("://").unwrap_or(("http", url));
    let auth = rest.split(['/', '?', '#']).next().unwrap_or_default();
    let auth = auth.rsplit('@').next().unwrap_or_default();
    let default = if scheme.eq_ignore_ascii_case("https") {
        "443"
    } else {
        "80"
    };
    match auth.rsplit_once(':') {
        Some((h, p)) if !p.contains(']') => (h.to_lowercase(), p.to_owned()),
        _ => (auth.to_lowercase(), default.to_owned()),
    }
}

/// A URL safe to show: no userinfo, query or fragment.
pub fn public_url(url: &str) -> String {
    let (scheme, rest) = url.split_once("://").unwrap_or(("", url));
    let rest = rest.split(['?', '#']).next().unwrap_or_default();
    let (auth, path) = rest.find('/').map_or((rest, ""), |i| rest.split_at(i));
    let auth = auth.rsplit('@').next().unwrap_or_default();
    let sep = if scheme.is_empty() { "" } else { "://" };
    format!("{scheme}{sep}{auth}{path}")
}

/// The port the proxy listens on (8317 when the config does not say).
fn own_port(root: &Node) -> String {
    match root
        .get("server")
        .map(|s| s.text("port"))
        .unwrap_or_default()
    {
        p if p.is_empty() || p == "0" => "8317".into(),
        p => p,
    }
}

fn points_here(url: &str, root: &Node, origin: &Origin) -> bool {
    let (host, port) = authority(url);
    let local = ["127.0.0.1", "localhost", "[::1]", "0.0.0.0"].contains(&host.as_str())
        || host == origin.host.to_lowercase();
    local && !port.is_empty() && (port == own_port(root) || port == origin.port)
}

pub(crate) fn provider_groups(root: &Node, origin: &Origin) -> Vec<Group> {
    config::groups(root)
        .iter()
        .enumerate()
        .map(|(index, g)| {
            let url = g.text("base-url");
            Group {
                index,
                name: g.text("name"),
                points_here: points_here(&url, root, origin),
                prefix: g.text("prefix"),
                base_url: public_url(&url),
                disabled: g.flag("disabled"),
                priority: g.int("priority").unwrap_or(0),
                editable: !g.flow && !g.anchored && !g.entries().is_empty(),
            }
        })
        .collect()
}

fn login_label(channel: &str) -> String {
    format!("login:{channel}")
}

/// Every real (non-router) model name and who serves it.
fn sources(
    root: &Node,
    groups: &[Group],
    inventory: &Inventory,
    routers: &BTreeSet<String>,
) -> Sources {
    let mut out = Sources::default();
    for (g, node) in groups.iter().zip(config::groups(root)) {
        if g.points_here {
            continue;
        }
        let prefix = node.text("prefix");
        for m in node.get("models").map_or(&[][..], Node::items) {
            let alias = match m.text("alias") {
                a if a.is_empty() => m.text("name"),
                a => a,
            };
            out.add(&alias, &g.name, !g.disabled);
            if !prefix.is_empty() {
                out.add(&format!("{prefix}/{alias}"), &g.name, !g.disabled);
            }
        }
    }
    // Provider API keys (claude, gemini, codex, ...).
    for (family, list) in root.get("api-keys").map_or(&[][..], Node::entries) {
        let Some(family) = family.as_str().filter(|f| *f != "openai-compatibility") else {
            continue;
        };
        let label = format!("key:{family}");
        for group in list.items() {
            let on = !group.flag("disabled");
            let models = group.get("models").map_or(&[][..], Node::items);
            let keys = group.get("keys").map_or(&[][..], Node::items);
            let nested = keys
                .iter()
                .flat_map(|k| k.get("models").map_or(&[][..], Node::items));
            let mut listed = false;
            for m in models.iter().chain(nested) {
                listed = true;
                let alias = m.text("alias");
                out.add(
                    if alias.is_empty() {
                        m.as_str().unwrap_or_default()
                    } else {
                        &alias
                    },
                    &label,
                    on,
                );
                out.add(&m.text("name"), &label, on);
            }
            if !listed {
                for m in inventory.catalogs.get(family).into_iter().flatten() {
                    out.add(m, &label, on);
                }
            }
        }
    }
    for file in &inventory.files {
        for m in &file.models {
            if !routers.contains(&m.to_lowercase()) {
                out.add(m, &login_label(&file.provider), !file.disabled);
            }
        }
    }
    out
}

struct Raw {
    name: String,
    members: Vec<Member>,
}

/// The priority the proxy reads for a login channel: its best enabled account's.
fn login_priority(channel: &str, inventory: &Inventory) -> i64 {
    inventory
        .files
        .iter()
        .filter(|f| !f.disabled && f.provider.eq_ignore_ascii_case(channel))
        .map(|f| f.priority)
        .max()
        .unwrap_or(0)
}

/// The status of a model offered by a login channel's alias.
fn login_status(channel: &str, model: &str, alias: &str, inventory: &Inventory) -> &'static str {
    let files: Vec<&AuthFile> = inventory
        .files
        .iter()
        .filter(|f| f.provider.eq_ignore_ascii_case(channel))
        .collect();
    let has = |list: &[String], x: &str| list.iter().any(|m| m.eq_ignore_ascii_case(x));
    let catalog = inventory.catalogs.get(channel);
    // A login lists the model itself (fork) or only the alias that replaced it.
    let offers = |f: &&AuthFile| {
        has(&f.models, model)
            || has(&f.models, alias) && catalog.is_none_or(|c| c.is_empty() || has(c, model))
    };
    if files.iter().any(|f| !f.disabled && offers(f)) {
        "ok"
    } else if files.is_empty() || files.iter().any(|f| !f.disabled) {
        "unavailable"
    } else {
        "provider-disabled"
    }
}

fn reaches(
    name: &str,
    target: &str,
    graph: &BTreeMap<String, Vec<String>>,
    seen: &mut BTreeSet<String>,
) -> bool {
    graph.get(name).into_iter().flatten().any(|next| {
        next == target || seen.insert(next.clone()) && reaches(next, target, graph, seen)
    })
}

/// Why the router `name`, which cannot answer, cannot.
fn blocked(
    name: &str,
    routers: &[Raw],
    index: &BTreeMap<String, usize>,
    graph: &BTreeMap<String, Vec<String>>,
    sources: &Sources,
    known: &mut BTreeMap<String, &'static str>,
) -> &'static str {
    if let Some(reason) = known.get(name) {
        return reason;
    }
    let Some(router) = index.get(name).map(|at| &routers[*at]) else {
        return "no-provider";
    };
    // Recursion stops at any router on a loop, so it always ends.
    let reason = if reaches(name, name, graph, &mut BTreeSet::new()) {
        "loop"
    } else {
        let causes: BTreeSet<&str> = router
            .members
            .iter()
            .filter(|m| m.enabled)
            .map(|m| match m.status {
                "provider-disabled" => "provider-off",
                "unavailable" | "ignored" => "no-provider",
                _ if m.router => blocked(
                    &m.name.to_lowercase(),
                    routers,
                    index,
                    graph,
                    sources,
                    known,
                ),
                _ if sources.state(&m.name) == Some(false) => "provider-off",
                _ => "no-provider",
            })
            .collect();
        match (causes.len(), causes.first()) {
            (0, _) if router.members.is_empty() => "empty",
            (0, _) => "router-off",
            (1, Some(only)) => match *only {
                "router-off" => "router-off",
                "provider-off" => "provider-off",
                "no-provider" => "no-provider",
                "loop" => "loop",
                "empty" => "empty",
                _ => "mixed",
            },
            _ => "mixed",
        }
    };
    known.insert(name.to_owned(), reason);
    reason
}

/// Routers whose members were all removed, by the comments that keep their names.
/// A comment left behind never turns a listed name or a real model into one.
fn emptied(
    text: &Text,
    root: &Node,
    groups: &[Group],
    inventory: &Inventory,
    lists: &[(ListRef, Vec<config::Entry>)],
) -> BTreeMap<String, (String, Option<ListRef>)> {
    let mut out = BTreeMap::new();
    let markers = config::markers(text);
    if markers.is_empty() {
        return out;
    }
    // A login also lists the aliases it was given, so where its channel has a
    // catalog only the catalog says which names are real models.
    let real = Inventory {
        files: inventory
            .files
            .iter()
            .filter(|f| {
                inventory
                    .catalogs
                    .get(&f.provider)
                    .is_none_or(Vec::is_empty)
            })
            .cloned()
            .collect(),
        catalogs: inventory.catalogs.clone(),
    };
    let real = sources(root, groups, &real, &BTreeSet::new());
    let in_catalog = |name: &str| {
        let mut all = inventory.catalogs.values().flatten();
        all.any(|m| m.eq_ignore_ascii_case(name))
    };
    for (name, at) in markers {
        let key = name.to_lowercase();
        let listed = lists
            .iter()
            .any(|(_, entries)| entries.iter().any(|e| e.alias.to_lowercase() == key));
        if !listed && real.state(&name).is_none() && !in_catalog(&name) {
            out.insert(key, (name, config::holder(text, root, at)));
        }
    }
    out
}

/// Routers that only survive as comments in a login channel with nothing switched on.
pub fn parked_alone(text: &Text) -> Result<Vec<Warning>, String> {
    let root = text.parse()?;
    let markers = config::markers(text);
    let mut out: Vec<Warning> = Vec::new();
    for list in config::lists(&root) {
        let ListRef::Oauth { channel } = &list else {
            continue;
        };
        let entries = config::entries(text, &root, &list);
        if entries.iter().any(|e| e.enabled) {
            continue;
        }
        let kept = markers
            .iter()
            .filter(|(_, at)| config::holder(text, &root, *at).as_ref() == Some(&list));
        let names = entries.iter().map(|e| &e.alias);
        for name in names.chain(kept.map(|(name, _)| name)) {
            if !out
                .iter()
                .any(|w| w.router == *name && w.member == *channel)
            {
                out.push(Warning {
                    code: "go-drops",
                    router: name.clone(),
                    member: channel.clone(),
                });
            }
        }
    }
    Ok(out)
}

pub fn analyze(text: &Text, inventory: &Inventory, origin: &Origin) -> Result<View, String> {
    let root = text.parse()?;
    let groups = provider_groups(&root, origin);

    // Which aliases are routers: any login alias, anything in a group that points
    // here, and any alias several entries of the config share.
    let mut lists = Vec::new();
    let mut count: BTreeMap<String, usize> = BTreeMap::new();
    let mut names = BTreeSet::new();
    for list in config::lists(&root) {
        let entries = config::entries(text, &root, &list);
        for e in &entries {
            let key = e.alias.to_lowercase();
            // Providers that serve one model id under its own name are not a router.
            if e.name.to_lowercase() != key {
                *count.entry(key.clone()).or_default() += 1;
            }
            let is_router = match &list {
                ListRef::Oauth { .. } => true,
                ListRef::Compat { group } => groups[*group].points_here,
            };
            if is_router {
                names.insert(key);
            }
        }
        lists.push((list, entries));
    }
    names.extend(count.into_iter().filter(|(_, n)| *n > 1).map(|(k, _)| k));
    let empty = emptied(text, &root, &groups, inventory, &lists);
    names.extend(empty.keys().cloned());
    let sources = sources(&root, &groups, inventory, &names);

    let mut raw: Vec<Raw> = Vec::new();
    let mut index: BTreeMap<String, usize> = BTreeMap::new();
    for (list, entries) in &lists {
        let mut claimed = BTreeSet::new();
        // A commented copy of an entry that exists (active, or already listed) is
        // only a leftover comment, not another member.
        let pair = |e: &config::Entry| (e.alias.to_lowercase(), e.name.to_lowercase());
        let mut listed: BTreeSet<_> = entries.iter().filter(|e| e.enabled).map(pair).collect();
        for e in entries {
            if !e.enabled && !listed.insert(pair(e)) {
                continue;
            }
            let key = e.alias.to_lowercase();
            if !names.contains(&key) {
                continue;
            }
            let (status, priority, labels) = match list {
                ListRef::Oauth { channel } => {
                    let mut status = login_status(channel, &e.name, &e.alias, inventory);
                    // The proxy keeps one model per alias and channel.
                    if e.enabled && !claimed.insert(key.clone()) {
                        status = "ignored";
                    }
                    let priority = login_priority(channel, inventory);
                    (status, priority, vec![login_label(channel)])
                }
                ListRef::Compat { group } => {
                    let g = &groups[*group];
                    let status = if g.disabled {
                        "provider-disabled"
                    } else if !g.points_here {
                        "upstream"
                    } else {
                        "" // resolved below, once every router is known
                    };
                    let labels = if g.points_here {
                        Vec::new()
                    } else {
                        vec![g.name.clone()]
                    };
                    (status, g.priority, labels)
                }
            };
            let at = *index.entry(key).or_insert_with(|| {
                raw.push(Raw {
                    name: e.alias.clone(),
                    members: Vec::new(),
                });
                raw.len() - 1
            });
            raw[at].members.push(Member {
                name: e.name.clone(),
                list: list.clone(),
                enabled: e.enabled,
                status: if e.enabled { status } else { "disabled" },
                router: false,
                reason: "",
                priority,
                sources: labels,
            });
        }
    }

    let mut homes = BTreeMap::new();
    for (key, (name, home)) in empty {
        index.insert(key.clone(), raw.len());
        raw.push(Raw {
            name,
            members: Vec::new(),
        });
        homes.insert(key, home);
    }

    // A router is live when some list the proxy reads gives it an enabled entry:
    // only calls to a live router come back through this proxy.
    let live: BTreeSet<String> = raw
        .iter()
        .filter(|r| {
            r.members
                .iter()
                .any(|m| m.enabled && m.status != "provider-disabled")
        })
        .map(|r| r.name.to_lowercase())
        .collect();
    // Members of groups that point here: another router, or a model by name.
    for router in &mut raw {
        for m in &mut router.members {
            let ListRef::Compat { group } = &m.list else {
                continue;
            };
            if !groups[*group].points_here {
                continue;
            }
            m.router = index.contains_key(&m.name.to_lowercase());
            if !m.router {
                m.sources = sources.labels(&m.name);
            }
        }
    }

    // Only calls through this proxy can recurse.
    let graph: BTreeMap<String, Vec<String>> = raw
        .iter()
        .map(|r| {
            let next = r
                .members
                .iter()
                .filter(|m| m.status.is_empty() && live.contains(&m.name.to_lowercase()))
                .map(|m| m.name.to_lowercase())
                .collect();
            (r.name.to_lowercase(), next)
        })
        .collect();

    // Fixed point: a router is usable through a sub-router only if that one is.
    // An empty status is a member still to be resolved by name.
    let mut usable: BTreeSet<String> = BTreeSet::new();
    let works = |m: &Member, usable: &BTreeSet<String>| match m.status {
        "ok" | "upstream" | "router" => true,
        "" => usable.contains(&m.name.to_lowercase()) || sources.state(&m.name) == Some(true),
        _ => false,
    };
    loop {
        let before = usable.len();
        for r in &raw {
            if r.members.iter().any(|m| works(m, &usable)) {
                usable.insert(r.name.to_lowercase());
            }
        }
        if usable.len() == before {
            break;
        }
    }

    // Reasons read the unresolved members, so collect them before resolving.
    let mut known = BTreeMap::new();
    let reasons: BTreeMap<String, &'static str> = index
        .keys()
        .filter(|key| !usable.contains(*key))
        .map(|key| {
            let reason = blocked(key, &raw, &index, &graph, &sources, &mut known);
            (key.clone(), reason)
        })
        .collect();
    for router in &mut raw {
        for m in &mut router.members {
            if !m.status.is_empty() {
                continue;
            }
            let key = m.name.to_lowercase();
            m.status = if m.router && usable.contains(&key) {
                "router"
            } else {
                m.sources = sources.labels(&m.name);
                match sources.state(&m.name) {
                    Some(true) => "ok",
                    _ if m.router => {
                        m.reason = reasons.get(&key).copied().unwrap_or("mixed");
                        "cannot-answer"
                    }
                    Some(false) => "provider-disabled",
                    None => "unavailable",
                }
            };
        }
    }

    let mut warnings = Vec::new();
    let mut warn = |code, router: &str, member: &str| {
        warnings.push(Warning {
            code,
            router: router.into(),
            member: member.into(),
        });
    };
    let routers: Vec<Router> = raw
        .into_iter()
        .map(|r| {
            let key = r.name.to_lowercase();
            let in_cycle = reaches(&key, &key, &graph, &mut BTreeSet::new());
            // Nobody switched an empty router off: it has nothing to switch.
            let enabled = r.members.is_empty() || r.members.iter().any(|m| m.enabled);
            let count = r
                .members
                .iter()
                .filter(|m| matches!(m.status, "ok" | "upstream" | "router"))
                .count();
            if in_cycle {
                warn("cycle", &r.name, "");
            }
            if r.members.is_empty() {
                warn("empty", &r.name, "");
            } else if !enabled {
                warn("router-disabled", &r.name, "");
            } else if count == 0 {
                warn("no-usable", &r.name, "");
            } else if count == 1 {
                warn("single", &r.name, "");
            }
            for m in &r.members {
                match m.status {
                    "unavailable" => warn("unavailable", &r.name, &m.name),
                    "provider-disabled" => warn("provider-disabled", &r.name, &m.name),
                    "disabled" => warn("disabled", &r.name, &m.name),
                    // A router on a loop already has its own warning.
                    "cannot-answer" if !in_cycle => warn("cannot-answer", &r.name, &m.name),
                    "ignored" => warn("ignored", &r.name, &m.name),
                    _ => {}
                }
            }
            // A real provider outside this router also answers to its name.
            let own: BTreeSet<&String> = r
                .members
                .iter()
                .filter(|m| m.enabled)
                .flat_map(|m| &m.sources)
                .collect();
            if sources.labels(&r.name).iter().any(|l| !own.contains(l)) {
                warn("shadows-model", &r.name, "");
            }
            Router {
                usable: count,
                reason: reasons.get(&key).copied().unwrap_or_default(),
                enabled,
                in_cycle,
                home: homes.remove(&key).flatten(),
                name: r.name,
                members: r.members,
            }
        })
        .collect();

    // A group that calls this proxy needs one of the proxy's own client keys.
    let client_keys: BTreeSet<&str> = root
        .path(&["access", "api-keys"])
        .map_or(&[][..], Node::items)
        .iter()
        .filter_map(Node::as_str)
        .collect();
    for (g, node) in groups.iter().zip(config::groups(&root)) {
        let keys = node.get("keys").map_or(&[][..], Node::items);
        let good = keys
            .iter()
            .any(|k| client_keys.contains(k.text("api-key").as_str()));
        if g.points_here && !g.disabled && !client_keys.is_empty() && !good {
            warn("self-key", &g.name, "");
        }
    }

    let mut available: Vec<Available> = routers
        .iter()
        .map(|r| Available {
            name: r.name.clone(),
            router: true,
            sources: Vec::new(),
        })
        .collect();
    available.extend(
        sources
            .0
            .values()
            .filter(|(name, _)| !names.contains(&name.to_lowercase()))
            .filter(|(_, by)| by.values().any(|on| *on))
            .map(|(name, by)| Available {
                name: name.clone(),
                router: false,
                sources: by.keys().cloned().collect(),
            }),
    );

    let routing = root.get("routing");
    let text_of = |k: &str| routing.map(|r| r.text(k)).unwrap_or_default();
    let settings = Settings {
        port: own_port(&root),
        strategy: match text_of("strategy") {
            s if s.is_empty() => "round-robin".into(),
            s => s,
        },
        session_affinity: routing.is_some_and(|r| r.flag("session-affinity")),
        session_affinity_ttl: text_of("session-affinity-ttl"),
        force_model_prefix: routing.is_some_and(|r| r.flag("force-model-prefix")),
        max_retry_credentials: routing
            .and_then(|r| r.get("retry"))
            .and_then(|r| r.int("max-retry-credentials"))
            .unwrap_or(0),
        traffic: root
            .path(&["plugins", "configs", "router-studio"])
            .is_some_and(|c| c.flag("traffic")),
    };
    let mut channels: BTreeSet<String> = root
        .path(&config::OAUTH)
        .map_or(&[][..], Node::entries)
        .iter()
        .filter_map(|(k, _)| k.as_str().map(str::to_owned))
        .collect();
    channels.extend(inventory.files.iter().map(|f| f.provider.clone()));
    Ok(View {
        routers,
        groups,
        available,
        warnings,
        settings,
        channels: channels.into_iter().filter(|c| !c.is_empty()).collect(),
    })
}
