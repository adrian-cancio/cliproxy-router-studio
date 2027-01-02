//! The proxy files the failure of a routing group's only member of a router under the
//! router's name, not the model, so a model put where another failed is skipped until the
//! pause ends. Saving the group
//! with `disable-cooling: true` makes both hosts drop what they remember for it; a second
//! save then puts the file as it was asked for. Nothing else is reset: providers and
//! logins file their failures by their own model and keep them.

use crate::config::{self, ListRef};
use crate::edit::{Op, same, set_cooling_off};
use crate::model::{self, Group, Origin};
use crate::yaml::{Node, Text};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, Default, Serialize)]
pub struct Cooling {
    /// Routing groups whose remembered failures the first save drops.
    pub forget: Vec<String>,
    /// Groups that need it but are written in a way this editor cannot change.
    pub cannot: Vec<String>,
    /// Other routers in the groups of `forget`, whose pauses are dropped with them.
    pub others: Vec<String>,
}

/// An enabled entry: where it is (a group by name and occurrence, or a login), the
/// router and the model.
type Place = (String, String, String);

struct Entry {
    /// The group's index; `None` in a login channel.
    group: Option<usize>,
    place: Place,
    /// The group's priority and whether it is switched off.
    rank: (i64, bool),
    router: String,
    model: String,
}

/// Group names with their occurrence, which stay the same when other groups come or go.
fn identities(root: &Node) -> Vec<String> {
    let mut seen: BTreeMap<String, usize> = BTreeMap::new();
    config::groups(root)
        .iter()
        .map(|g| {
            let name = g.text("name").to_lowercase();
            let n = seen.entry(name.clone()).or_default();
            *n += 1;
            format!("group {name} {n}")
        })
        .collect()
}

fn entries(text: &Text, root: &Node) -> Vec<Entry> {
    let groups = identities(root);
    let mut out = Vec::new();
    for list in config::lists(root) {
        let (group, at) = match &list {
            ListRef::Compat { group } => (Some(*group), groups[*group].clone()),
            ListRef::Oauth { channel } => (None, format!("login {}", channel.to_lowercase())),
        };
        let rank = group.map_or((0, false), |g| {
            let node = &config::groups(root)[g];
            (node.int("priority").unwrap_or(0), node.flag("disabled"))
        });
        for e in config::entries(text, root, &list) {
            if e.enabled {
                out.push(Entry {
                    group,
                    place: (at.clone(), e.alias.to_lowercase(), e.name.to_lowercase()),
                    rank,
                    router: e.alias,
                    model: e.name,
                });
            }
        }
    }
    out
}

/// Whether `model`, listed in a group, asks this proxy for `router`.
fn names(model: &str, router: &str, groups: &[Group]) -> bool {
    let router = router.to_lowercase();
    let model = model.to_lowercase();
    model == router
        || groups.iter().any(|g| {
            !g.prefix.is_empty() && model == format!("{}/{router}", g.prefix.to_lowercase())
        })
}

/// The group whose settings the proxy applies to group `g`: both hosts look them up by
/// name, and the first enabled group with it wins. `None` without a name, or when a real
/// provider shares it and would lose its own pauses too.
fn settings_of(nodes: &[Node], groups: &[Group], g: usize) -> Option<usize> {
    let name = |n: &Node| n.text("name").trim().to_lowercase();
    let wanted = name(&nodes[g]);
    let mut sharing = (0..nodes.len()).filter(|&i| {
        !groups[i].disabled && !groups[i].base_url.is_empty() && name(&nodes[i]) == wanted
    });
    let first = sharing.next()?;
    let ours = groups[first].points_here && sharing.all(|i| groups[i].points_here);
    (ours && !wanted.is_empty()).then_some(first)
}

/// Whether the proxy pauses this group's members after a failure.
fn pauses(root: &Node, group: &Node) -> bool {
    match group.get("disable-cooling") {
        Some(_) => !group.flag("disable-cooling"),
        None => !root
            .path(&["routing", "cooldown"])
            .is_some_and(|c| c.flag("disable-cooling")),
    }
}

/// What must be forgotten for `after` to behave as written, and the file to save first
/// for that.
pub(crate) fn plan(
    before: &Text,
    after: &Text,
    origin: &Origin,
    ops: &[Op],
) -> Result<(Cooling, Option<Text>), String> {
    let old_root = before.parse()?;
    let root = after.parse()?;
    let known: BTreeSet<String> = identities(&old_root).into_iter().collect();
    // A renamed router keeps its models where they were.
    let renamed = |name: String| {
        ops.iter().fold(name, |name, op| match op {
            Op::RenameRouter { router, to, .. } if same(&name, router) => to.to_lowercase(),
            _ => name,
        })
    };
    let was: BTreeMap<Place, (i64, bool)> = entries(before, &old_root)
        .into_iter()
        .map(|e| {
            let (at, router, model) = e.place;
            ((at, renamed(router), renamed(model)), e.rank)
        })
        .collect();
    let is = entries(after, &root);
    let now: BTreeMap<&Place, (i64, bool)> = is.iter().map(|e| (&e.place, e.rank)).collect();
    let groups = model::provider_groups(&root, origin);
    let nodes = config::groups(&root);
    // A group created by this change has nothing remembered. A real provider's group is
    // left alone: the editor never puts another model in one, so what it remembers is
    // still about the model it holds.
    let routing = |e: &Entry| {
        e.group
            .filter(|&g| groups[g].points_here && !groups[g].disabled)
    };
    let existing = |e: &Entry| known.contains(&e.place.0);

    // Where a model arrives, what was remembered there is about another one.
    let mut stale: BTreeSet<usize> = is
        .iter()
        .filter(|e| !was.contains_key(&e.place) && existing(e))
        .filter_map(routing)
        .collect();
    // A router whose members or order changed may answer again.
    let mut changed: Vec<String> = was
        .iter()
        .filter(|(place, rank)| now.get(*place) != Some(*rank))
        .map(|(place, _)| place.1.clone())
        .chain(
            is.iter()
                .filter(|e| was.get(&e.place) != Some(&e.rank))
                .map(|e| e.router.to_lowercase()),
        )
        .collect();
    changed.sort();
    changed.dedup();
    // The routers that hold a changed one remember its failures as their own.
    let mut next = 0;
    while next < changed.len() {
        let inner = changed[next].clone();
        next += 1;
        for e in is.iter().filter(|e| names(&e.model, &inner, &groups)) {
            let Some(group) = routing(e) else { continue };
            if existing(e) {
                stale.insert(group);
            }
            if !changed.iter().any(|r| same(r, &e.router)) {
                changed.push(e.router.clone());
            }
        }
    }

    let label = |g: usize| match &groups[g].name {
        n if n.is_empty() => format!("#{}", g + 1),
        n => n.clone(),
    };
    let mut out = Cooling::default();
    // The groups whose line the proxy reads, for the stale ones.
    let mut write = BTreeSet::new();
    for g in stale {
        match settings_of(nodes, &groups, g) {
            Some(at) if pauses(&root, &nodes[at]) => {
                write.insert(at);
            }
            Some(_) => {}
            None if pauses(&root, &nodes[g]) => out.cannot.push(label(g)),
            None => {}
        }
    }
    let mut clear = after.clone();
    let mut others = BTreeSet::new();
    // Last first, so that a line added to one group does not move those still to edit.
    for &at in write.iter().rev() {
        let mut edited = clear.clone();
        if set_cooling_off(&mut edited, at).is_err() || edited.parse().is_err() {
            out.cannot.push(label(at));
            continue;
        }
        clear = edited;
        out.forget.insert(0, label(at));
        for e in &is {
            let shares = e
                .group
                .is_some_and(|g| settings_of(nodes, &groups, g) == Some(at));
            if shares && !changed.iter().any(|r| same(r, &e.router)) {
                others.insert(e.router.clone());
            }
        }
    }
    out.others = others.into_iter().collect();
    let clear = (!out.forget.is_empty()).then_some(clear);
    Ok((out, clear))
}
