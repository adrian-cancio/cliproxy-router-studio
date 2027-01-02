//! Line-level edits. Each operation re-parses the text and touches only its own lines,
//! so comments and unrelated settings survive byte for byte.

use crate::config::{self, COMPAT, Entry, ListRef, OAUTH};
use crate::fallback::{self, Pick};
use crate::yaml::{self, Kind, Node, Text, byte_col, indent_of, scalar};
use serde::Deserialize;
use std::collections::BTreeMap;

/// Comment markers: a member disabled on its own, or because its router was disabled.
const OFF: &str = "# ";
const ROUTER_OFF: &str = "#~ ";

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "op", rename_all = "snake_case", deny_unknown_fields)]
pub enum Op {
    AddMember {
        list: ListRef,
        router: String,
        model: String,
    },
    RemoveMember {
        list: ListRef,
        router: String,
        model: String,
    },
    SetMember {
        list: ListRef,
        router: String,
        model: String,
        enabled: bool,
    },
    /// Put `to`, held in `to_list`, where `model` was; it stays as switched as before.
    ReplaceMember {
        list: ListRef,
        router: String,
        model: String,
        to_list: ListRef,
        to: String,
    },
    SetRouter {
        router: String,
        enabled: bool,
    },
    RenameRouter {
        router: String,
        to: String,
        /// Groups that call this proxy and name the router as a member.
        references: Vec<usize>,
    },
    DeleteRouter {
        router: String,
        drop_references: Vec<usize>,
    },
    SetTraffic {
        enabled: bool,
    },
    CreateGroup {
        name: String,
        base_url: String,
        priority: Option<i64>,
    },
    SetGroup {
        group: usize,
        disabled: Option<bool>,
        priority: Option<i64>,
    },
    /// Put a router's members into backup levels, best first; see [`crate::fallback`].
    SetLevels {
        router: String,
        levels: Vec<Vec<Pick>>,
        /// Enabled, editable groups that call this proxy.
        groups: Vec<usize>,
        /// Priority of each login channel, where it is not 0.
        #[serde(default)]
        logins: BTreeMap<String, i64>,
        base_url: String,
    },
}

pub fn apply(text: &mut Text, op: &Op) -> Result<(), String> {
    let mut mended = text.clone();
    config::mend(&mut mended)?;
    let before = mended.lines.clone();
    change(&mut mended, op)?;
    // An edit with nothing to do leaves the file as it was.
    if mended.lines != before {
        *text = mended;
    }
    Ok(())
}

fn change(text: &mut Text, op: &Op) -> Result<(), String> {
    match op {
        Op::AddMember {
            list,
            router,
            model,
        } => add_member(text, list, router, model),
        Op::RemoveMember {
            list,
            router,
            model,
        } => {
            let e = find(text, list, router, model, true)?;
            remove_member(text, list, &e)
        }
        Op::ReplaceMember {
            list,
            router,
            model,
            to_list,
            to,
        } => replace(text, list, router, model, to_list, to),
        Op::SetMember {
            list,
            router,
            model,
            enabled,
        } => {
            // Prefer the copy that is in the wanted state: then nothing is left to do.
            let e = find(text, list, router, model, true)?;
            match (e.enabled, *enabled) {
                (true, false) => disable(text, list, &e, OFF),
                (false, true) => {
                    let taken = |x: &Entry| x.enabled && same(&x.alias, &e.alias);
                    if matches!(list, ListRef::Oauth { .. })
                        && matching(text, list, taken)?.is_some()
                    {
                        return Err("a login channel honours only one model per alias; disable the other one first".into());
                    }
                    enable(text, list, &e)
                }
                _ => Ok(()),
            }
        }
        Op::SetRouter { router, enabled } => set_router(text, router, *enabled),
        Op::RenameRouter {
            router,
            to,
            references,
        } => rename(text, router, to, references),
        Op::DeleteRouter {
            router,
            drop_references,
        } => delete(text, router, drop_references),
        Op::CreateGroup {
            name,
            base_url,
            priority,
        } => create_group(text, name, base_url, *priority),
        Op::SetGroup {
            group,
            disabled,
            priority,
        } => set_group(text, *group, *disabled, *priority),
        Op::SetLevels {
            router,
            levels,
            groups,
            logins,
            base_url,
        } => fallback::set_levels(text, router, levels, groups, logins, base_url),
        Op::SetTraffic { enabled } => set_traffic(text, *enabled),
    }
}

pub(crate) fn check_name(name: &str) -> Result<(), String> {
    if name.trim() != name
        || name.is_empty()
        || name.len() > 200
        || name.chars().any(char::is_control)
    {
        return Err(
            "names must be non-empty, without surrounding spaces or control characters".into(),
        );
    }
    Ok(())
}

pub(crate) fn same(a: &str, b: &str) -> bool {
    a.to_lowercase() == b.to_lowercase()
}

pub(crate) fn matching(
    text: &Text,
    list: &ListRef,
    pick: impl Fn(&Entry) -> bool,
) -> Result<Option<Entry>, String> {
    let root = text.parse()?;
    Ok(config::entries(text, &root, list)
        .into_iter()
        .find(|e| pick(e)))
}

/// The entry for `model` in `router`; an active one wins over a commented one.
fn find(
    text: &Text,
    list: &ListRef,
    router: &str,
    model: &str,
    active_first: bool,
) -> Result<Entry, String> {
    let is = |e: &Entry| same(&e.alias, router) && same(&e.name, model);
    let preferred = matching(text, list, |e| is(e) && e.enabled == active_first)?;
    match preferred {
        Some(e) => Some(e),
        None => matching(text, list, is)?,
    }
    .ok_or_else(|| format!("{model} is not a member of {router}"))
}

/// Whether a commented entry was turned off by the router switch.
fn marked(text: &Text, e: &Entry) -> bool {
    !e.enabled && text.lines[e.start].trim_start().starts_with("#~")
}

/// The list must be block style and not shared through YAML anchors.
fn guard(value: &Node) -> Result<(), String> {
    if value.anchored || matches!(value.kind, Kind::Alias) {
        return Err("this list uses YAML anchors or aliases; edit it by hand".into());
    }
    if !(value.is_null() || matches!(value.kind, Kind::Seq(_))) {
        return Err("expected a list here".into());
    }
    Ok(())
}

/// Turn `key: [a, b]` or `key: []` into block style so lines can be edited.
pub(crate) fn to_block(text: &mut Text, list: &ListRef) -> Result<(), String> {
    let root = text.parse()?;
    let (key, value) = config::slot(&root, list).ok_or("list not found")?;
    guard(value)?;
    if value.is_null() && value.line == key.line {
        // `key: ~` would not accept items below it.
        let line = &text.lines[key.line];
        let (a, b) = (byte_col(line, value.col), byte_col(line, value.end_col));
        text.lines[key.line] = format!("{}{}", line[..a].trim_end(), &line[b..]);
    }
    if !value.flow {
        return Ok(());
    }
    let line = text.lines[value.line].clone();
    let before = &line[..byte_col(&line, value.col)];
    if value.end_line != value.line || value.line != key.line || before.contains(['{', '[']) {
        return Err(
            "this list is written in inline style across lines; rewrite it in block style".into(),
        );
    }
    let after = &line[byte_col(&line, value.end_col)..];
    let mut lines = vec![
        format!("{}{}", before.trim_end(), after)
            .trim_end()
            .to_owned(),
    ];
    let pad = " ".repeat(key.col + 2);
    for item in value.items() {
        if item.end_line != item.line {
            return Err("unsupported inline list".into());
        }
        let raw = &line[byte_col(&line, item.col)..byte_col(&line, item.end_col)];
        lines.push(format!("{pad}- {raw}"));
    }
    text.lines.splice(value.line..=value.line, lines);
    Ok(())
}

/// A list with no active item must read as `[]`, not as null.
pub(crate) fn settle(text: &mut Text, list: &ListRef) -> Result<(), String> {
    let root = text.parse()?;
    let Some((key, value)) = config::slot(&root, list) else {
        return Ok(());
    };
    if value.is_null() {
        let line = &text.lines[key.line];
        let at = byte_col(line, key.end_col);
        let Some(colon) = line[at..].find(':').map(|i| at + i + 1) else {
            return Err("cannot locate the list key".into());
        };
        let rest = line[colon..]
            .trim_start()
            .trim_start_matches(['~', 'n', 'u', 'l']);
        let comment = if rest.starts_with('#') {
            format!(" {rest}")
        } else {
            String::new()
        };
        text.lines[key.line] = format!("{} []{comment}", &line[..colon]);
    }
    Ok(())
}

fn entry_lines(oauth: bool, flow: bool, pad: &str, model: &str, router: &str) -> Vec<String> {
    let mut fields = vec![("name", scalar(model)), ("alias", scalar(router))];
    if oauth {
        fields.push(("fork", "true".into()));
        fields.push(("force-mapping", "true".into()));
    }
    if flow {
        let inner: Vec<_> = fields.iter().map(|(k, v)| format!("{k}: {v}")).collect();
        return vec![format!("{pad}- {{{}}}", inner.join(", "))];
    }
    fields
        .iter()
        .enumerate()
        .map(|(i, (k, v))| format!("{pad}{}{k}: {v}", if i == 0 { "- " } else { "  " }))
        .collect()
}

pub(crate) fn add_member(
    text: &mut Text,
    list: &ListRef,
    router: &str,
    model: &str,
) -> Result<(), String> {
    check_name(router)?;
    check_name(model)?;
    let oauth = matches!(list, ListRef::Oauth { .. });
    if oauth && same(router, model) {
        return Err("a login alias cannot point at its own name".into());
    }
    ensure_slot(text, list)?;
    to_block(text, list)?;
    let root = text.parse()?;
    let entries = config::entries(text, &root, list);
    if let Some(e) = entries
        .iter()
        .find(|e| same(&e.alias, router) && same(&e.name, model))
    {
        return Err(if e.enabled {
            format!("{model} is already a member of {router}")
        } else {
            format!("{model} is a disabled member of {router}; enable it instead")
        });
    }
    if oauth && entries.iter().any(|e| e.enabled && same(&e.alias, router)) {
        return Err(
            "a login channel honours only one model per alias; a second one would be ignored"
                .into(),
        );
    }
    let (key, value) = config::slot(&root, list).ok_or("list not found")?;
    let block = config::List { key, value };
    let pad = " ".repeat(block.dash_column(text, &entries));
    let flow = entries.iter().find(|e| e.enabled).is_some_and(|e| {
        let l = text.lines[e.start].trim_start();
        l.starts_with("- {")
    });
    let at = entries
        .iter()
        .rfind(|e| same(&e.alias, router))
        .map_or_else(|| config::list_end(text, key, value), |e| e.end);
    text.lines
        .splice(at..at, entry_lines(oauth, flow, &pad, model, router));
    unmark(text, router);
    Ok(())
}

fn remove(text: &mut Text, list: &ListRef, e: &Entry) -> Result<(), String> {
    if e.enabled {
        let flow = {
            let root = text.parse()?;
            config::slot(&root, list).is_some_and(|(_, v)| v.flow)
        };
        if flow {
            to_block(text, list)?;
            let e = find(text, list, &e.alias, &e.name, true)?;
            text.lines.drain(e.start..e.end);
            return settle(text, list);
        }
    }
    text.lines.drain(e.start..e.end);
    settle(text, list)
}

/// Whether any list still has an entry, active or commented, under this name.
fn listed(text: &Text, router: &str) -> Result<bool, String> {
    for list in all_lists(text)? {
        if matching(text, &list, |e| same(&e.alias, router))?.is_some() {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Drop the comments that keep `router` as an empty router; true if there was one.
fn unmark(text: &mut Text, router: &str) -> bool {
    let lines: Vec<usize> = config::markers(text)
        .into_iter()
        .filter(|(name, _)| same(name, router))
        .map(|(_, at)| at)
        .collect();
    for at in lines.iter().rev() {
        text.lines.remove(*at);
    }
    !lines.is_empty()
}

/// Remove an entry. A router left without any keeps its name in a comment, so that
/// members can still be given to it.
fn remove_member(text: &mut Text, list: &ListRef, e: &Entry) -> Result<(), String> {
    remove(text, list, e)?;
    if listed(text, &e.alias)? {
        return Ok(());
    }
    unmark(text, &e.alias);
    let root = text.parse()?;
    let (key, value) = config::slot(&root, list).ok_or("list not found")?;
    let at = config::list_end(text, key, value);
    let line = format!("{}{}{}", " ".repeat(key.col + 2), config::EMPTY, e.alias);
    text.lines.insert(at, line);
    Ok(())
}

fn replace(
    text: &mut Text,
    list: &ListRef,
    router: &str,
    model: &str,
    to_list: &ListRef,
    to: &str,
) -> Result<(), String> {
    check_name(to)?;
    let old = find(text, list, router, model, true)?;
    if list == to_list && same(model, to) {
        return Ok(());
    }
    let new = |e: &Entry| same(&e.alias, router) && same(&e.name, to);
    if matching(text, to_list, new)?.is_some() {
        return Err(format!("{to} is already a member of {router}"));
    }
    let off = !old.enabled;
    if list == to_list {
        // Only the model id changes: comments and other fields stay where they are.
        to_block(text, list)?;
        let old = find(text, list, router, model, !off)?;
        if !retext(text, list, &old, "name", to)? || matching(text, list, new)?.is_none() {
            return Err(format!(
                "{model} has no alias of its own in this entry; edit it by hand"
            ));
        }
        return settle(text, list);
    }
    let marker = if marked(text, &old) { ROUTER_OFF } else { OFF };
    // Added first, so the router is never left without a member in between.
    add_member(text, to_list, router, to)?;
    if off {
        let added = find(text, to_list, router, to, true)?;
        disable(text, to_list, &added, marker)?;
    }
    let old = find(text, list, router, model, !off)?;
    remove(text, list, &old)
}

fn disable(text: &mut Text, list: &ListRef, e: &Entry, marker: &str) -> Result<(), String> {
    to_block(text, list)?;
    let root = text.parse()?;
    let (_, value) = config::slot(&root, list).ok_or("list not found")?;
    guard(value)?;
    let index = value
        .items()
        .iter()
        .position(|i| {
            same(&i.text("name"), &e.name) && {
                let alias = i.text("alias");
                same(if alias.is_empty() { &e.name } else { &alias }, &e.alias)
            }
        })
        .ok_or("member not found")?;
    let item = &value.items()[index];
    if item.anchored {
        return Err("this entry uses a YAML anchor; edit it by hand".into());
    }
    let (start, end, dash) = config::entry_range(text, item)?;
    if text.lines[start].chars().take(dash).any(|c| c != ' ') {
        return Err("this entry shares a line with other content; edit it by hand".into());
    }
    let pad = " ".repeat(dash);
    let mut lines = Vec::new();
    for line in &text.lines[start..end] {
        let body = line.get(dash..).filter(|_| indent_of(line) >= dash);
        lines.push(match body {
            Some(body) => format!("{pad}{marker}{body}"),
            None => line.clone(),
        });
    }
    // Entries without an explicit alias would not be recognised once commented.
    if item.text("alias").is_empty() {
        lines.push(format!("{pad}{marker}  alias: {}", scalar(&e.alias)));
    }
    text.lines.splice(start..end, lines);
    settle(text, list)
}

fn enable(text: &mut Text, list: &ListRef, e: &Entry) -> Result<(), String> {
    let was = marked(text, e);
    to_block(text, list)?;
    // Lines may have moved; take the same commented entry again.
    let e = matching(text, list, |x| {
        !x.enabled && x.body == e.body && marked(text, x) == was
    })?
    .ok_or("member not found")?;
    let root = text.parse()?;
    let entries = config::entries(text, &root, list);
    let (key, value) = config::slot(&root, list).ok_or("list not found")?;
    let pad = " ".repeat(config::List { key, value }.dash_column(text, &entries));
    let lines: Vec<String> = e.body.iter().map(|l| format!("{pad}{l}")).collect();
    text.lines.splice(e.start..e.start + e.body.len(), lines);
    Ok(())
}

fn all_lists(text: &Text) -> Result<Vec<ListRef>, String> {
    Ok(config::lists(&text.parse()?))
}

fn set_router(text: &mut Text, router: &str, enabled: bool) -> Result<(), String> {
    let mine = |text: &Text, list: &ListRef| -> Result<Vec<Entry>, String> {
        let root = text.parse()?;
        let mut entries = config::entries(text, &root, list);
        entries.retain(|e| same(&e.alias, router));
        Ok(entries)
    };
    // Enabling restores what the router switch turned off. If nothing carries that
    // mark (everything was commented by hand), it restores every member.
    let (mut found, mut any_on, mut any_marked) = (false, false, false);
    for list in all_lists(text)? {
        for e in mine(text, &list)? {
            found = true;
            any_on |= e.enabled;
            any_marked |= marked(text, &e);
        }
    }
    if !found {
        return Err(format!("router {router} not found"));
    }
    if enabled && !any_marked && any_on {
        return Ok(());
    }
    for list in all_lists(text)? {
        // Each step changes one entry, so this cannot need more steps than lines.
        for _ in 0..=text.lines.len() {
            let entries = mine(text, &list)?;
            let next = entries.iter().find(|e| {
                if !enabled {
                    return e.enabled;
                }
                let twin = entries.iter().any(|x| x.enabled && same(&x.name, &e.name));
                // Unmarked entries of a login list are alternatives: restore one.
                let taken = !any_marked
                    && matches!(list, ListRef::Oauth { .. })
                    && entries.iter().any(|x| x.enabled);
                !e.enabled && !twin && !taken && (!any_marked || marked(text, e))
            });
            let Some(e) = next else { break };
            if enabled {
                enable(text, &list, e)?;
            } else {
                disable(text, &list, e, ROUTER_OFF)?;
            }
        }
    }
    Ok(())
}

/// Replace the scalar value of `key` in an entry, wherever the entry is written.
fn retext(text: &mut Text, list: &ListRef, e: &Entry, key: &str, to: &str) -> Result<bool, String> {
    let (line, col, end_col) = if e.enabled {
        let root = text.parse()?;
        let (_, value) = config::slot(&root, list).ok_or("list not found")?;
        let node = value
            .items()
            .iter()
            .filter(|i| (e.start..e.end).contains(&i.line))
            .find(|i| i.text("name") == e.name)
            .and_then(|i| i.get(key));
        let Some(n) = node else { return Ok(false) };
        if n.anchored || n.end_line != n.line || matches!(n.kind, Kind::Alias) {
            return Err("this name uses a YAML form that must be edited by hand".into());
        }
        (n.line, n.col, n.end_col)
    } else {
        let body = yaml::parse(&e.body.join("\n"))?;
        let Some(n) = body.items().first().and_then(|i| i.get(key)) else {
            return Ok(false);
        };
        let line = e.start + n.line;
        let shift = text.lines[line].chars().count() - e.body[n.line].chars().count();
        (line, n.col + shift, n.end_col + shift)
    };
    let l = &text.lines[line];
    let (a, b) = (byte_col(l, col), byte_col(l, end_col));
    text.lines[line] = format!("{}{}{}", &l[..a], scalar(to), &l[b..]);
    Ok(true)
}

fn rename(text: &mut Text, router: &str, to: &str, references: &[usize]) -> Result<(), String> {
    check_name(to)?;
    if router == to {
        return Ok(());
    }
    for list in all_lists(text)? {
        if !same(router, to) && matching(text, &list, |e| same(&e.alias, to))?.is_some() {
            return Err(format!("{to} already exists"));
        }
    }
    if !same(router, to) && config::markers(text).iter().any(|(n, _)| same(n, to)) {
        return Err(format!("{to} already exists"));
    }
    let mut found = false;
    for (name, at) in config::markers(text) {
        if same(&name, router) {
            found = true;
            let line = &text.lines[at];
            let pad = &line[..line.len() - line.trim_start().len()];
            text.lines[at] = format!("{pad}{}{to}", config::EMPTY);
        }
    }
    for list in all_lists(text)? {
        // Elsewhere `name` is a provider's own model id and must never change.
        let refs = matches!(&list, ListRef::Compat { group } if references.contains(group));
        let touched = |e: &Entry| same(&e.alias, router) || refs && same(&e.name, router);
        if matching(text, &list, touched)?.is_none() {
            continue;
        }
        // Inline items are edited in place when possible; block style otherwise.
        to_block(text, &list).ok();
        let root = text.parse()?;
        for i in 0..config::entries(text, &root, &list).len() {
            let nth = |text: &Text| -> Result<Option<Entry>, String> {
                let root = text.parse()?;
                Ok(config::entries(text, &root, &list).into_iter().nth(i))
            };
            let Some(e) = nth(text)? else { break };
            if same(&e.alias, router) {
                found = true;
                if !retext(text, &list, &e, "alias", to)? {
                    return Err(format!("{router} has no explicit alias to rename"));
                }
            }
            if refs && same(&e.name, router) && !same(&e.alias, router) {
                let Some(e) = nth(text)? else { break };
                retext(text, &list, &e, "name", to)?;
            }
        }
    }
    found
        .then_some(())
        .ok_or_else(|| format!("router {router} not found"))
}

fn delete(text: &mut Text, router: &str, drop_references: &[usize]) -> Result<(), String> {
    let mut found = false;
    for list in all_lists(text)? {
        let refs = matches!(&list, ListRef::Compat { group } if drop_references.contains(group));
        while let Some(e) = matching(text, &list, |e| {
            same(&e.alias, router) || refs && same(&e.name, router)
        })? {
            if same(&e.alias, router) {
                found = true;
                remove(text, &list, &e)?;
            } else {
                // A parent that listed nothing else stays, empty.
                remove_member(text, &list, &e)?;
            }
        }
    }
    found |= unmark(text, router);
    found
        .then_some(())
        .ok_or_else(|| format!("router {router} not found"))
}

/// Line after the last line of mapping `node` (comments deeper than it included).
fn map_end(text: &Text, node: &Node, col: usize) -> usize {
    let mut end = node.end_line + 1;
    let mut i = end;
    while let Some(line) = text.lines.get(i) {
        if !line.trim().is_empty() {
            if indent_of(line) < col {
                break;
            }
            end = i + 1;
        }
        i += 1;
    }
    end
}

/// Remove an empty `{}`, `[]` or null written after a key, keeping any comment.
/// The recorded end of a flow node runs past that comment, so find its bracket.
fn drop_empty(text: &mut Text, node: &Node) {
    let line = &text.lines[node.line];
    let a = byte_col(line, node.col);
    let b = if node.flow {
        line[a..].find(['}', ']']).map_or(line.len(), |i| a + i + 1)
    } else {
        byte_col(line, node.end_col)
    };
    text.lines[node.line] = format!("{}{}", line[..a].trim_end(), &line[b..]);
}

/// Create `path` as nested block mappings where missing, with `leaf` under the last key.
fn ensure_path(text: &mut Text, path: &[&str], leaf: &[String]) -> Result<(), String> {
    let root = text.parse()?;
    let mut node = &root;
    let mut depth = 0;
    let mut key_col = 0;
    let mut key_line = 0;
    while depth < path.len() {
        let Some((k, v)) = node.entry(path[depth]) else {
            break;
        };
        (node, key_col, key_line) = (v, k.col, k.line);
        depth += 1;
    }
    if depth == path.len() {
        return Ok(());
    }
    if node.anchored || matches!(node.kind, Kind::Alias) {
        return Err("this section uses YAML anchors; edit it by hand".into());
    }
    let empty = depth > 0 && (node.is_null() || node.flow && node.entries().is_empty());
    if depth > 0 && node.flow && !empty {
        return Err(format!(
            "{} is written inline; rewrite it in block style",
            path[..depth].join(".")
        ));
    }
    if depth > 0 && !empty && !matches!(node.kind, Kind::Map(_)) {
        return Err(format!("{} is not a mapping", path[..depth].join(".")));
    }
    let col = if depth == 0 {
        0
    } else if empty {
        key_col + 2
    } else {
        node.col
    };
    let at = if depth == 0 {
        text.footer_start()
    } else if empty {
        if node.flow {
            drop_empty(text, node);
        }
        key_line + 1
    } else {
        map_end(text, node, col)
    };
    let mut lines = Vec::new();
    let mut pad = col;
    for key in &path[depth..] {
        lines.push(format!("{:pad$}{}:", "", scalar(key)));
        pad += 2;
    }
    if leaf.is_empty() {
        let last = lines.pop().ok_or("empty path")?;
        lines.push(format!("{last} []"));
    } else {
        lines.extend(leaf.iter().map(|l| format!("{:pad$}{l}", "")));
    }
    text.lines.splice(at..at, lines);
    Ok(())
}

pub(crate) fn ensure_slot(text: &mut Text, list: &ListRef) -> Result<(), String> {
    let root = text.parse()?;
    if config::slot(&root, list).is_some() {
        return Ok(());
    }
    match list {
        ListRef::Oauth { channel } => {
            check_name(channel)?;
            ensure_path(text, &[OAUTH[0], OAUTH[1], channel], &[])
        }
        ListRef::Compat { group } => {
            let item = config::groups(&root)
                .get(*group)
                .ok_or("provider group not found")?;
            if item.flow || item.anchored || matches!(item.kind, Kind::Alias) {
                return Err(
                    "this provider group is written inline; rewrite it in block style".into(),
                );
            }
            let (_, end, _) = yaml::item_range(text, item)?;
            let pad = " ".repeat(item.col);
            text.lines.splice(end..end, [format!("{pad}models: []")]);
            Ok(())
        }
    }
}

pub(crate) fn create_group(
    text: &mut Text,
    name: &str,
    base_url: &str,
    priority: Option<i64>,
) -> Result<(), String> {
    check_name(name)?;
    check_name(base_url)?;
    let root = text.parse()?;
    if config::groups(&root)
        .iter()
        .any(|g| same(&g.text("name"), name))
    {
        return Err(format!("a provider group called {name} already exists"));
    }
    // The proxy calls itself through this group, so it needs one of its client keys.
    let key = root
        .path(&["access", "api-keys"])
        .and_then(|k| k.items().first())
        .and_then(Node::as_str)
        .map(str::to_owned);
    let mut item = vec![format!("- name: {}", scalar(name))];
    item.push(format!("  base-url: {}", scalar(base_url)));
    if let Some(p) = priority {
        item.push(format!("  priority: {p}"));
    }
    match key {
        Some(k) => {
            item.push("  keys:".into());
            item.push(format!("    - api-key: {}", scalar(&k)));
        }
        None => item.push("  keys: []".into()),
    }
    item.push("  models: []".into());
    match root.path(&COMPAT) {
        None => ensure_path(text, &COMPAT, &item),
        Some(list) => {
            guard(list)?;
            let (key, _) = root
                .path(&COMPAT[..1])
                .and_then(|n| n.entry(COMPAT[1]))
                .ok_or("list not found")?;
            if list.flow && !list.items().is_empty() {
                return Err(
                    "api-keys.openai-compatibility is written inline; rewrite it in block style"
                        .into(),
                );
            }
            if list.flow {
                let line = &text.lines[list.line];
                let (a, b) = (byte_col(line, list.col), byte_col(line, list.end_col));
                text.lines[list.line] = format!("{}{}", line[..a].trim_end(), &line[b..]);
            }
            let root = text.parse()?;
            let (key_col, value) = (key.col, root.path(&COMPAT).ok_or("list not found")?);
            let col = match value.items().first() {
                Some(first) => yaml::dash_of(text, first)?.1,
                None => key_col + 2,
            };
            let at = match value.items().last() {
                Some(last) => yaml::item_range(text, last)?.1,
                None => {
                    let line = root
                        .path(&COMPAT[..1])
                        .and_then(|n| n.entry(COMPAT[1]))
                        .map_or(key.line, |(k, _)| k.line);
                    line + 1
                }
            };
            let pad = " ".repeat(col);
            text.lines
                .splice(at..at, item.into_iter().map(|l| format!("{pad}{l}")));
            Ok(())
        }
    }
}

/// Set or insert a scalar field of a provider group.
fn set_field(text: &mut Text, group: usize, field: &str, value: &str) -> Result<(), String> {
    let root = text.parse()?;
    let item = config::groups(&root)
        .get(group)
        .ok_or("provider group not found")?;
    if item.flow || item.anchored || matches!(item.kind, Kind::Alias) {
        return Err("this provider group is written inline; rewrite it in block style".into());
    }
    if let Some(n) = item.get(field) {
        if n.anchored || n.is_null() || n.end_line != n.line || matches!(n.kind, Kind::Alias) {
            return Err(format!(
                "{field} is written in a way that must be edited by hand"
            ));
        }
        let line = &text.lines[n.line];
        let (a, b) = (byte_col(line, n.col), byte_col(line, n.end_col));
        text.lines[n.line] = format!("{}{value}{}", &line[..a], &line[b..]);
    } else {
        let (first_key, first) = item.entries().first().ok_or("empty provider group")?;
        if first.end_line != first_key.line {
            return Err("cannot find a place for the new field".into());
        }
        let line = format!("{}{field}: {value}", " ".repeat(item.col));
        text.lines.insert(first.end_line + 1, line);
    }
    Ok(())
}

/// Turn a group's cooling off; see [`crate::cooling`].
pub(crate) fn set_cooling_off(text: &mut Text, group: usize) -> Result<(), String> {
    set_field(text, group, "disable-cooling", "true")
}

pub(crate) fn set_group(
    text: &mut Text,
    group: usize,
    disabled: Option<bool>,
    priority: Option<i64>,
) -> Result<(), String> {
    if let Some(d) = disabled {
        set_field(text, group, "disabled", &d.to_string())?;
    }
    if let Some(p) = priority {
        set_field(text, group, "priority", &p.to_string())?;
    }
    Ok(())
}

/// `plugins.configs.router-studio.traffic`: the opt-in for counting live traffic.
fn set_traffic(text: &mut Text, enabled: bool) -> Result<(), String> {
    const PATH: [&str; 3] = ["plugins", "configs", "router-studio"];
    const INLINE: &str =
        "the router-studio settings are written inline; rewrite them in block style";
    let root = text.parse()?;
    let entry = root
        .path(&PATH[..2])
        .and_then(|configs| configs.entry(PATH[2]));
    let line = format!("traffic: {enabled}");
    let Some((key, node)) = entry else {
        if !enabled {
            return Ok(());
        }
        // This page is served by the plugin, so its new entry says it is on.
        return ensure_path(text, &PATH, &["enabled: true".into(), line]);
    };
    if node.anchored || matches!(node.kind, Kind::Alias) {
        return Err("this section uses YAML anchors; edit it by hand".into());
    }
    if let Some((name, value)) = node.entry("traffic") {
        if node.flow {
            return Err(INLINE.into());
        }
        // Nothing, or a written null: the parser's columns for it are not the value's.
        if value.is_null() && !value.anchored {
            if !enabled {
                return Ok(());
            }
            let old = &text.lines[name.line];
            let after = byte_col(old, name.col);
            let colon = old[after..]
                .find(':')
                .map(|i| after + i)
                .ok_or("cannot find the traffic setting")?;
            let note = old[colon..]
                .find(" #")
                .map_or("", |i| &old[colon + i..])
                .to_owned();
            text.lines[name.line] = format!("{} {enabled}{note}", &old[..=colon]);
            return Ok(());
        }
        if value.anchored || value.end_line != value.line || matches!(value.kind, Kind::Alias) {
            return Err("traffic is written in a way that must be edited by hand".into());
        }
        if value.as_str() == Some(if enabled { "true" } else { "false" }) {
            return Ok(());
        }
        let old = &text.lines[value.line];
        let (a, b) = (byte_col(old, value.col), byte_col(old, value.end_col));
        let gap = if old[..a].ends_with(':') { " " } else { "" };
        text.lines[value.line] = format!("{}{gap}{enabled}{}", &old[..a], &old[b..]);
        return Ok(());
    }
    if !enabled {
        return Ok(());
    }
    let pad;
    let at;
    if node.is_null() || node.flow && node.entries().is_empty() {
        // Drop a written `{}` or `~`, keeping any comment after it.
        if node.line == key.line && node.end_col > node.col {
            drop_empty(text, node);
        }
        (pad, at) = (key.col + 2, key.line + 1);
    } else if node.flow || !matches!(node.kind, Kind::Map(_)) {
        return Err(INLINE.into());
    } else {
        (pad, at) = (node.col, map_end(text, node, node.col));
    }
    text.lines.insert(at, format!("{:pad$}{line}", ""));
    Ok(())
}
