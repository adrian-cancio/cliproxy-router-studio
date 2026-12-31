//! Backup order. "This first, then that" becomes the only ordered fallback native
//! routing has: the same router name in provider groups of different `priority`.
//!
//! A level is one priority. Only the router being ordered is affected: a group that
//! holds anything else keeps its priority, and entries move between groups instead.

use crate::config::{self, ListRef};
use crate::edit::{
    Op, add_member, check_name, create_group, ensure_slot, matching, same, set_group, settle,
    to_block,
};
use crate::yaml::{self, Node, Text, indent_of, scalar};
use serde::Deserialize;
use std::collections::BTreeMap;

/// One member in the wanted order.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Pick {
    /// Where the member is now; absent for one to be added.
    #[serde(default)]
    pub list: Option<ListRef>,
    pub model: String,
}

/// A member the proxy currently uses.
struct Member {
    list: ListRef,
    name: String,
    priority: i64,
}

struct Group {
    priority: i64,
    /// Calls this proxy and can receive entries.
    routing: bool,
    /// Every entry, commented ones included, belongs to the router, so changing the
    /// priority changes nothing else.
    own: bool,
    empty: bool,
    off: bool,
}

/// Read the groups and the members of `router` that are in use.
fn survey(
    text: &Text,
    router: &str,
    routing: &[usize],
    logins: &BTreeMap<String, i64>,
) -> Result<(Vec<Group>, Vec<Member>), String> {
    let root = text.parse()?;
    let groups: Vec<Group> = config::groups(&root)
        .iter()
        .enumerate()
        .map(|(index, node)| {
            let entries = config::entries(text, &root, &ListRef::Compat { group: index });
            let editable = !node.flow && !node.anchored;
            Group {
                priority: node.int("priority").unwrap_or(0),
                // A prefix would hide the name from the other levels.
                routing: routing.contains(&index) && editable && node.text("prefix").is_empty(),
                own: editable
                    && !entries.is_empty()
                    && entries.iter().all(|e| same(&e.alias, router)),
                empty: entries.is_empty(),
                off: node.flag("disabled"),
            }
        })
        .collect();
    let mut members = Vec::new();
    for list in config::lists(&root) {
        let priority = match &list {
            ListRef::Compat { group } if groups[*group].off => continue,
            ListRef::Compat { group } => groups[*group].priority,
            ListRef::Oauth { channel } => logins.get(&channel.to_lowercase()).copied().unwrap_or(0),
        };
        for e in config::entries(text, &root, &list) {
            if e.enabled && same(&e.alias, router) {
                members.push(Member {
                    list: list.clone(),
                    name: e.name,
                    priority,
                });
                // A login channel honours one entry per alias; the rest are ignored.
                if matches!(list, ListRef::Oauth { .. }) {
                    break;
                }
            }
        }
    }
    Ok((groups, members))
}

/// Match each pick to a member; `None` for the ones to add.
fn place(
    router: &str,
    levels: &[Vec<Pick>],
    members: &[Member],
) -> Result<Vec<Vec<Option<usize>>>, String> {
    let mut used = vec![false; members.len()];
    let mut added: Vec<&str> = Vec::new();
    let mut out = Vec::new();
    for level in levels {
        if level.is_empty() {
            return Err("a backup level has no member".into());
        }
        let mut row = Vec::new();
        for pick in level {
            let found = match &pick.list {
                Some(list) => Some(
                    (0..members.len())
                        .find(|&i| {
                            !used[i]
                                && members[i].list == *list
                                && same(&members[i].name, &pick.model)
                        })
                        .ok_or_else(|| format!("{} is not a member of {router}", pick.model))?,
                ),
                None => {
                    check_name(&pick.model)?;
                    let taken = members.iter().any(|m| same(&m.name, &pick.model))
                        || added.iter().any(|a| same(a, &pick.model));
                    if taken {
                        return Err(format!("{} is already a member of {router}", pick.model));
                    }
                    added.push(&pick.model);
                    None
                }
            };
            if let Some(i) = found {
                used[i] = true;
            }
            row.push(found);
        }
        out.push(row);
    }
    match used.iter().position(|u| !u) {
        Some(i) => Err(format!("{} has no level", members[i].name)),
        None => Ok(out),
    }
}

/// The priority of each level: strictly decreasing, reusing the router's own numbers
/// so that reordering moves as little as possible.
fn priorities(
    rows: &[Vec<Option<usize>>],
    members: &[Member],
    fixed: &[bool],
) -> Result<Vec<i64>, String> {
    let mut slots: Vec<i64> = members.iter().map(|m| m.priority).collect();
    slots.sort_unstable_by(|a, b| b.cmp(a));
    slots.dedup();
    // Members whose priority cannot change pin their level.
    let mut pinned: Vec<Option<(i64, &str)>> = Vec::new();
    for row in rows {
        let mut pin: Option<(i64, &str)> = None;
        for &i in row.iter().flatten().filter(|&&i| fixed[i]) {
            let m = &members[i];
            match pin {
                Some((p, other)) if p != m.priority => {
                    return Err(format!(
                        "{other} and {} cannot share a level: their priority is set by their provider",
                        m.name
                    ));
                }
                _ => pin = Some((m.priority, &m.name)),
            }
        }
        pinned.push(pin);
    }
    let mut out: Vec<i64> = Vec::new();
    for (at, pin) in pinned.iter().enumerate() {
        let upper = out.last().map(|p| p.saturating_sub(1));
        // Leave room for the pinned levels below.
        let lower = pinned[at..]
            .iter()
            .enumerate()
            .filter_map(|(below, p)| p.map(|(p, _)| p.saturating_add(below as i64)))
            .max();
        let fits = |p: i64| upper.is_none_or(|u| p <= u) && lower.is_none_or(|l| p >= l);
        let p = match pin {
            Some((p, _)) => *p,
            None => slots
                .iter()
                .copied()
                .find(|&p| fits(p))
                .or(upper)
                .unwrap_or_else(|| lower.unwrap_or(0).max(0)),
        };
        if !fits(p) {
            let name = pinned[at..].iter().flatten().next().map_or("", |x| x.1);
            return Err(format!(
                "{name} cannot go there: its priority is set by its provider"
            ));
        }
        out.push(p);
    }
    Ok(out)
}

/// The comment on a line, if any, quotes respected.
fn comment_of(line: &str) -> Option<&str> {
    let (mut quote, mut previous) = (None, ' ');
    for (at, c) in line.char_indices() {
        match quote {
            Some(q) if c == q && previous != '\\' => quote = None,
            Some(_) => {}
            None if c == '#' && previous.is_whitespace() => return Some(&line[at..]),
            None if (c == '"' || c == '\'') && !previous.is_alphanumeric() => quote = Some(c),
            None => {}
        }
        previous = c;
    }
    None
}

/// Add a member, or switch back on the one the list already has switched off.
fn add_or_enable(text: &mut Text, list: &ListRef, router: &str, model: &str) -> Result<(), String> {
    let off = |e: &config::Entry| !e.enabled && same(&e.alias, router) && same(&e.name, model);
    if matching(text, list, off)?.is_none() {
        return add_member(text, list, router, model);
    }
    let op = Op::SetMember {
        list: list.clone(),
        router: router.into(),
        model: model.into(),
        enabled: true,
    };
    crate::edit::apply(text, &op)
}

fn holds(text: &Text, group: usize, router: &str, model: &str) -> Result<bool, String> {
    let is = |e: &config::Entry| e.enabled && same(&e.alias, router) && same(&e.name, model);
    Ok(matching(text, &ListRef::Compat { group }, is)?.is_some())
}

/// The proxy ignores a login's second entry for one alias; switch those off before the
/// first one leaves, or they would start to get requests.
fn quiet(text: &mut Text, list: &ListRef, router: &str, used: &str) -> Result<(), String> {
    if !matches!(list, ListRef::Oauth { .. }) {
        return Ok(());
    }
    let other = |e: &config::Entry| e.enabled && same(&e.alias, router) && !same(&e.name, used);
    while let Some(e) = matching(text, list, other)? {
        disable_entry(text, list, router, &e.name)?;
    }
    Ok(())
}

fn disable_entry(text: &mut Text, list: &ListRef, router: &str, model: &str) -> Result<(), String> {
    let op = Op::SetMember {
        list: list.clone(),
        router: router.into(),
        model: model.into(),
        enabled: false,
    };
    crate::edit::apply(text, &op)
}

/// Switch off a member that another copy already stands for.
fn switch_off(text: &mut Text, list: &ListRef, router: &str, model: &str) -> Result<(), String> {
    quiet(text, list, router, model)?;
    disable_entry(text, list, router, model)
}

/// Carry an entry, with its comments, from one list into a provider group.
fn carry(
    text: &mut Text,
    from: &ListRef,
    router: &str,
    model: &str,
    group: usize,
) -> Result<(), String> {
    let to = ListRef::Compat { group };
    let is = |e: &config::Entry| e.enabled && same(&e.alias, router) && same(&e.name, model);
    if matching(text, &to, is)?.is_some() {
        return Err(format!("{model} is already a member of {router}"));
    }
    quiet(text, from, router, model)?;
    to_block(text, from)?;
    let source = matching(text, from, is)?.ok_or("member not found")?;
    let root = text.parse()?;
    let (_, value) = config::slot(&root, from).ok_or("list not found")?;
    if value
        .items()
        .iter()
        .any(|i| i.line >= source.start && i.line < source.end && anchored(i))
    {
        return Err("this entry uses a YAML anchor; edit it by hand".into());
    }
    if let ListRef::Oauth { channel } = from
        && let Some(alias) = hidden(text, channel, router, model)
    {
        return Err(format!(
            "the {channel} login renames {model} to {alias}, so a routing group cannot call it by its name"
        ));
    }
    let old: Vec<String> = text.lines[source.start..source.end].to_vec();
    let dash = indent_of(&old[0]);
    let lines: Vec<String> = match from {
        ListRef::Compat { .. } => old
            .iter()
            .map(|l| match l.get(dash..).filter(|_| indent_of(l) >= dash) {
                Some(rest) => rest.to_owned(),
                None => l.trim_start().to_owned(),
            })
            .collect(),
        // Login-only fields (`fork`, `force-mapping`) mean nothing in a group.
        ListRef::Oauth { .. } => {
            let mut head = [
                format!("- name: {}", scalar(&source.name)),
                format!("  alias: {}", scalar(&source.alias)),
            ];
            let mut rest = Vec::new();
            for line in &old {
                let Some(comment) = comment_of(line) else {
                    continue;
                };
                let body = line.trim_start().trim_start_matches("- ");
                let slot = ["name:", "alias:"].iter().position(|k| body.starts_with(k));
                match slot {
                    Some(at) => head[at] = format!("{} {comment}", head[at]),
                    None => rest.push(format!("  {comment}")),
                }
            }
            head.into_iter().chain(rest).collect()
        }
    };
    if matches!(&root.path(&config::COMPAT), Some(n) if n.anchored) {
        return Err("this list uses YAML anchors or aliases; edit it by hand".into());
    }
    ensure_slot(text, &to)?;
    to_block(text, &to)?;
    let root = text.parse()?;
    let entries = config::entries(text, &root, &to);
    let (key, value) = config::slot(&root, &to).ok_or("list not found")?;
    let pad = " ".repeat(config::List { key, value }.dash_column(text, &entries));
    let at = entries
        .iter()
        .rfind(|e| same(&e.alias, router))
        .map_or_else(|| config::list_end(text, key, value), |e| e.end);
    text.lines
        .splice(at..at, lines.iter().map(|l| format!("{pad}{l}")));
    let source = matching(text, from, is)?.ok_or("member not found")?;
    text.lines.drain(source.start..source.end);
    let gone = if source.start < at {
        source.end - source.start
    } else {
        0
    };
    let added = at - gone..at - gone + lines.len();
    if matches!(from, ListRef::Oauth { .. }) {
        follow(text, from, &pad, added)?;
    }
    settle(text, from)
}

/// The Go host deletes a login channel with nothing in it, comments and all: when the
/// last entry leaves, the channel's comments go with it, above `added`.
fn follow(
    text: &mut Text,
    from: &ListRef,
    pad: &str,
    added: std::ops::Range<usize>,
) -> Result<(), String> {
    let root = text.parse()?;
    if !config::entries(text, &root, from).is_empty() {
        return Ok(());
    }
    let (key, value) = config::slot(&root, from).ok_or("list not found")?;
    let comments: Vec<usize> = (key.line + 1..config::list_end(text, key, value))
        .filter(|&i| {
            let line = text.lines[i].trim_start();
            line.starts_with('#') && !line.starts_with(config::EMPTY) && !added.contains(&i)
        })
        .collect();
    if comments.is_empty() {
        return Ok(());
    }
    let moved: Vec<String> = comments
        .iter()
        .map(|&i| format!("{pad}{}", text.lines[i].trim_start()))
        .collect();
    // The carried entry moves up by the comments that leave from above it.
    let before = comments.iter().filter(|&&i| i < added.start).count();
    for &i in comments.iter().rev() {
        text.lines.remove(i);
    }
    let at = added.start - before;
    text.lines.splice(at..at, moved);
    Ok(())
}

/// The other alias that replaces `model`'s own name in a login channel, if one does:
/// then, without `router`'s entry, nothing can call the model by its name.
fn hidden(text: &Text, channel: &str, router: &str, model: &str) -> Option<String> {
    let root = text.parse().ok()?;
    let list = ListRef::Oauth {
        channel: channel.to_owned(),
    };
    let (_, value) = config::slot(&root, &list)?;
    let others: Vec<&Node> = value
        .items()
        .iter()
        .filter(|i| same(&i.text("name"), model) && !same(&i.text("alias"), router))
        .collect();
    if others.iter().any(|i| i.flag("fork")) {
        return None;
    }
    others.first().map(|i| i.text("alias"))
}

fn anchored(node: &Node) -> bool {
    node.anchored
        || matches!(node.kind, yaml::Kind::Alias)
        || node.entries().iter().any(|(_, v)| anchored(v))
}

/// A group name nobody uses yet.
fn group_name(text: &Text, base: &str) -> Result<String, String> {
    let root = text.parse()?;
    let taken = |name: &str| {
        config::groups(&root)
            .iter()
            .any(|g| same(&g.text("name"), name))
    };
    Ok(std::iter::once(base.to_owned())
        .chain((2..).map(|i| format!("{base}-{i}")))
        .find(|name| !taken(name))
        .unwrap_or_else(|| base.to_owned()))
}

/// Arrange `router` into `levels`, best first. Nothing is touched for members that
/// already are at their level's priority.
pub(crate) fn set_levels(
    text: &mut Text,
    router: &str,
    levels: &[Vec<Pick>],
    routing: &[usize],
    logins: &BTreeMap<String, i64>,
    base_url: &str,
) -> Result<(), String> {
    check_name(router)?;
    let (mut groups, members) = survey(text, router, routing, logins)?;
    let rows = place(router, levels, &members)?;
    let fixed: Vec<bool> = members
        .iter()
        .map(|m| match &m.list {
            ListRef::Compat { group } => !groups[*group].routing && !groups[*group].own,
            ListRef::Oauth { .. } => false,
        })
        .collect();
    let mut wanted = priorities(&rows, &members, &fixed)?;
    // Moving a login's entry loses `fork` and `force-mapping`, so keep each one
    // where it is when the order still works, the best level first.
    let mut keep = fixed.clone();
    for &i in rows.iter().flatten().flatten() {
        if !matches!(members[i].list, ListRef::Oauth { .. }) {
            continue;
        }
        keep[i] = true;
        match priorities(&rows, &members, &keep) {
            Ok(p) => wanted = p,
            Err(_) => keep[i] = false,
        }
    }
    let mut target = vec![0; members.len()];
    for (row, p) in rows.iter().zip(&wanted) {
        for &i in row.iter().flatten() {
            target[i] = *p;
        }
    }
    let group_of = |m: &Member| match m.list {
        ListRef::Compat { group } => Some(group),
        ListRef::Oauth { .. } => None,
    };

    // A group that only holds this router can simply change priority: a provider has
    // to, and a routing group does unless another one already has that priority.
    let mut changed: BTreeMap<usize, i64> = BTreeMap::new();
    for g in 0..groups.len() {
        let mine: Vec<usize> = (0..members.len())
            .filter(|&i| group_of(&members[i]) == Some(g))
            .collect();
        let Some(&first) = mine.first() else { continue };
        let p = target[first];
        let together = mine.iter().all(|&i| target[i] == p);
        if !groups[g].own || p == groups[g].priority {
            continue;
        }
        let elsewhere = groups[g].routing
            && groups
                .iter()
                .any(|other| other.routing && !other.off && other.priority == p);
        if together && !elsewhere {
            changed.insert(g, p);
        } else if !groups[g].routing {
            return Err(format!(
                "{} cannot go there: its priority is set by its provider",
                members[first].name
            ));
        }
    }
    for (&g, &p) in &changed {
        groups[g].priority = p;
        set_group(text, g, None, Some(p))?;
    }

    for ((row, picks), &p) in rows.iter().zip(levels).zip(&wanted) {
        // The group this level already uses, so that its members take turns in it.
        let mut home = row
            .iter()
            .flatten()
            .filter_map(|&i| group_of(&members[i]))
            .find(|&g| groups[g].routing && groups[g].priority == p);
        // Only members of one list are sure to take turns: two lists of one priority
        // rotate or not depending on `routing.strategy`. So a level that changes is
        // gathered in one group, unless a provider holds part of it.
        let mut lists: Vec<&ListRef> = Vec::new();
        for &i in row.iter().flatten() {
            if !lists.contains(&&members[i].list) {
                lists.push(&members[i].list);
            }
        }
        let new = row.iter().any(Option::is_none);
        let gather = (new || row.iter().flatten().any(|&i| members[i].priority != p))
            // A provider's model id means nothing to another group: its entry stays.
            && !row.iter().flatten().any(|&i| group_of(&members[i]).is_some_and(|g| !groups[g].routing))
            && lists.len() + usize::from(new && home.is_none()) > 1;
        for (slot, pick) in row.iter().zip(picks) {
            let stays = slot.is_some_and(|i| match &members[i].list {
                ListRef::Compat { group } => {
                    groups[*group].priority == p && (!gather || home.is_none_or(|h| h == *group))
                }
                // A login entry that cannot be called by name stays where it is.
                ListRef::Oauth { channel } => {
                    members[i].priority == p
                        && (!gather || hidden(text, channel, router, &members[i].name).is_some())
                }
            });
            // An entry that names a provider's model id means nothing to another group.
            if !stays
                && let Some(i) = *slot
                && group_of(&members[i]).is_some_and(|g| !groups[g].routing)
            {
                return Err(format!(
                    "{} cannot go there: its priority is set by its provider",
                    members[i].name
                ));
            }
            if stays {
                if gather && let Some(g) = slot.and_then(|i| group_of(&members[i])) {
                    home = home.or(Some(g).filter(|&g| groups[g].routing));
                }
                continue;
            }
            let twin = picks.iter().filter(|x| same(&x.model, &pick.model)).count() > 1;
            let mut free = Vec::new();
            for g in 0..groups.len() {
                free.push(twin || !holds(text, g, router, &pick.model)?);
            }
            let group = match home.filter(|&g| free[g]) {
                Some(g) => g,
                None => {
                    let usable = |g: &Group| g.routing && !g.off;
                    let found = (0..groups.len())
                        .find(|&g| free[g] && usable(&groups[g]) && groups[g].priority == p);
                    match found {
                        Some(g) => g,
                        None => match groups.iter().position(|g| usable(g) && g.empty) {
                            Some(g) => {
                                set_group(text, g, None, Some(p))?;
                                groups[g].priority = p;
                                g
                            }
                            None => {
                                let base = if p < wanted[0] {
                                    "routers-backup"
                                } else {
                                    "routers"
                                };
                                let name = group_name(text, base)?;
                                create_group(text, &name, base_url, (p != 0).then_some(p))?;
                                groups.push(Group {
                                    priority: p,
                                    routing: true,
                                    own: false,
                                    empty: true,
                                    off: false,
                                });
                                groups.len() - 1
                            }
                        },
                    }
                }
            };
            // A second copy on the same level has nothing to add: switch it off.
            if let Some(i) = *slot
                && holds(text, group, router, &pick.model)?
            {
                switch_off(text, &members[i].list, router, &members[i].name)?;
                continue;
            }
            home = Some(group);
            groups[group].empty = false;
            match slot {
                Some(i) => carry(text, &members[*i].list, router, &members[*i].name, group)?,
                None => add_or_enable(text, &ListRef::Compat { group }, router, &pick.model)?,
            }
        }
    }
    Ok(())
}
