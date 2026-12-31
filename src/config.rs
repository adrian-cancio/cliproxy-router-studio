//! Router entries in the config: active list items and commented-out ones.

use crate::yaml::{self, Node, Text, indent_of};
use serde::{Deserialize, Serialize};

pub const COMPAT: [&str; 2] = ["api-keys", "openai-compatibility"];
pub const OAUTH: [&str; 2] = ["oauth", "model-alias"];
/// The comment that keeps a router's name once its last member is removed.
pub const EMPTY: &str = "# router-studio empty router: ";

/// A native list of `{name, alias}` entries.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum ListRef {
    Compat { group: usize },
    Oauth { channel: String },
}

const ENTRY_KEYS: [&str; 9] = [
    "name",
    "alias",
    "fork",
    "force-mapping",
    "display-name",
    "thinking",
    "image",
    "video",
    "is-compat",
];

/// An entry, or the line range `[start, end)` of a commented-out one.
#[derive(Debug, Clone)]
pub struct Entry {
    pub name: String,
    pub alias: String,
    pub enabled: bool,
    pub start: usize,
    pub end: usize,
    /// For commented entries: the YAML with its dash at column 0.
    pub body: Vec<String>,
}

pub fn groups(root: &Node) -> &[Node] {
    root.path(&COMPAT).map_or(&[], Node::items)
}

pub fn lists(root: &Node) -> Vec<ListRef> {
    let compat = (0..groups(root).len()).map(|group| ListRef::Compat { group });
    let oauth = root.path(&OAUTH).map_or(&[][..], Node::entries);
    compat
        .chain(oauth.iter().filter_map(|(k, _)| {
            k.as_str().map(|c| ListRef::Oauth {
                channel: c.to_owned(),
            })
        }))
        .collect()
}

/// The `key: value` pair holding the list, when the config has it.
pub fn slot<'a>(root: &'a Node, list: &ListRef) -> Option<(&'a Node, &'a Node)> {
    match list {
        ListRef::Compat { group } => groups(root).get(*group)?.entry("models"),
        ListRef::Oauth { channel } => root.path(&OAUTH)?.entry(channel),
    }
}

/// One past the last line belonging to the list, trailing comments included.
pub fn list_end(text: &Text, key: &Node, value: &Node) -> usize {
    // The position of a null value is wherever the next token is, so ignore it.
    let mut end = if value.is_null() {
        key.line + 1
    } else {
        value.end_line.max(key.line) + 1
    };
    let mut i = end;
    while let Some(line) = text.lines.get(i) {
        let indent = indent_of(line);
        if !line.trim().is_empty() {
            if line.trim_start().starts_with('#') {
                // The v0 management upload moves comments to column 0, so a commented
                // entry there still belongs to the list above it.
                if indent > key.col {
                    end = i + 1;
                } else if let Some(e) = commented_entry(&text.lines, i, text.lines.len()) {
                    end = e.end;
                    i = e.end;
                    continue;
                }
                // Other prose at column 0: keep looking for commented entries.
            } else if indent > key.col + 1 {
                end = i + 1;
            } else {
                break;
            }
        }
        i += 1;
    }
    end
}

/// The `key: [...]` pair of one list, for placing new lines.
pub struct List<'a> {
    pub key: &'a Node,
    pub value: &'a Node,
}

impl List<'_> {
    /// Column where `- ` items of this list are written.
    pub fn dash_column(&self, text: &Text, entries: &[Entry]) -> usize {
        entries
            .iter()
            .find(|e| e.enabled && !self.value.flow)
            .and_then(|e| {
                let line = &text.lines[e.start];
                line.trim_start().starts_with('-').then(|| indent_of(line))
            })
            .or_else(|| {
                entries
                    .iter()
                    .find(|e| !e.enabled)
                    .map(|e| indent_of(&text.lines[e.start]))
                    .filter(|col| *col >= self.key.col)
            })
            .unwrap_or(self.key.col + 2)
    }
}

/// Strip the comment marker (`#` or `#~`) and `drop` spaces from a comment line.
fn uncomment(line: &str, drop: usize) -> Option<&str> {
    let rest = line.trim_start().strip_prefix('#')?;
    let rest = rest.strip_prefix('~').unwrap_or(rest);
    let spaces = indent_of(rest).min(drop);
    Some(&rest[spaces..])
}

fn commented_entry(lines: &[String], at: usize, limit: usize) -> Option<Entry> {
    let first = lines[at].trim_start().strip_prefix('#')?;
    let first = first.strip_prefix('~').unwrap_or(first);
    let drop = indent_of(first);
    let head = &first[drop..];
    if !(head.starts_with("- ")) {
        return None;
    }
    let mut body = vec![head.to_owned()];
    let mut end = at + 1;
    while end < limit {
        match uncomment(&lines[end], drop) {
            Some(rest) if rest.starts_with(' ') && !rest.trim().is_empty() => {
                body.push(rest.to_owned());
                end += 1;
            }
            _ => break,
        }
    }
    // Longest prefix that reads as one entry: prose may follow a commented item.
    while !body.is_empty() {
        if let Ok(root) = yaml::parse(&body.join("\n"))
            && let [item] = root.items()
            && item
                .entries()
                .iter()
                .all(|(k, _)| k.as_str().is_some_and(|k| ENTRY_KEYS.contains(&k)))
            && !item.text("name").is_empty()
            && !item.text("alias").is_empty()
        {
            return Some(Entry {
                name: item.text("name"),
                alias: item.text("alias"),
                enabled: false,
                start: at,
                end: at + body.len(),
                body,
            });
        }
        body.pop();
    }
    None
}

/// The lines of a list entry, as [`yaml::item_range`] but without what only sits under it:
/// the Go host indents switched-off entries, and empty routers' names, below the entry
/// above them, and whatever is done to that entry must leave them alone.
pub fn entry_range(text: &Text, item: &Node) -> Result<(usize, usize, usize), String> {
    let (start, mut end, dash) = yaml::item_range(text, item)?;
    let comment = |i: usize| text.lines[i].trim_start().starts_with('#');
    let other = (item.end_line + 1..end).find(|&i| {
        text.lines[i].trim_start().starts_with(EMPTY)
            || commented_entry(&text.lines, i, end).is_some()
    });
    if let Some(mut at) = other {
        // The prose above it describes it, not the entry.
        while at > item.end_line + 1 && comment(at - 1) {
            at -= 1;
        }
        end = at;
    }
    Ok((start, end, dash))
}

/// Move switched-off entries and empty routers' names that sit between the lines of an
/// entry, where the Go host can leave them, below it: otherwise enabling, removing or
/// adding next to one would cut that entry apart.
pub fn mend(text: &mut Text) -> Result<(), String> {
    let root = text.parse()?;
    // Runs of comment and blank lines inside an entry, with the line to move them after.
    let mut moves: Vec<(usize, usize, usize)> = Vec::new();
    for list in lists(&root) {
        let Some((_, value)) = slot(&root, &list) else {
            continue;
        };
        if value.flow {
            continue;
        }
        for item in value.items() {
            let Ok((start, end, _)) = entry_range(text, item) else {
                continue;
            };
            let aside = |i: usize| {
                let line = text.lines[i].trim_start();
                line.is_empty() || line.starts_with('#')
            };
            let mut i = start + 1;
            while i < item.end_line {
                let from = i;
                while i < item.end_line && aside(i) {
                    i += 1;
                }
                let kept = (from..i).any(|at| {
                    text.lines[at].trim_start().starts_with(EMPTY)
                        || commented_entry(&text.lines, at, i).is_some()
                });
                if kept {
                    moves.push((from, i, end));
                }
                i += 1;
            }
        }
    }
    // From the bottom up, so that the lines still to move keep their numbers.
    moves.sort_unstable_by(|a, b| b.cmp(a));
    for (from, to, end) in moves {
        let run: Vec<String> = text.lines.drain(from..to).collect();
        let at = end - run.len();
        text.lines.splice(at..at, run);
    }
    Ok(())
}

/// The names kept by [`EMPTY`] comments, with the line of each.
pub fn markers(text: &Text) -> Vec<(String, usize)> {
    text.lines
        .iter()
        .enumerate()
        .filter_map(|(i, l)| Some((l.trim_start().strip_prefix(EMPTY)?.trim_end().to_owned(), i)))
        .filter(|(name, _)| !name.is_empty())
        .collect()
}

/// The list a comment on line `at` belongs to: the one holding the last line of YAML above
/// it. Indentation says nothing, since the Go host pulls comments out to the list's key.
pub fn holder(text: &Text, root: &Node, at: usize) -> Option<ListRef> {
    let code = (0..at).rev().find(|&i| {
        let line = text.lines[i].trim_start();
        !line.is_empty() && !line.starts_with('#')
    })?;
    lists(root).into_iter().find(|list| {
        slot(root, list).is_some_and(|(key, value)| {
            let last = if value.is_null() {
                key.line
            } else {
                value.end_line.max(key.line)
            };
            (key.line..=last).contains(&code)
        })
    })
}

/// Every entry of `list` in file order, commented ones included.
pub fn entries(text: &Text, root: &Node, list: &ListRef) -> Vec<Entry> {
    let Some((key, value)) = slot(root, list) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for item in value.items() {
        let (start, end) =
            entry_range(text, item).map_or((item.line, item.end_line + 1), |(s, e, _)| (s, e));
        let name = item.text("name");
        let alias = item.text("alias");
        out.push(Entry {
            alias: if alias.is_empty() {
                name.clone()
            } else {
                alias
            },
            name,
            enabled: true,
            start: if value.flow { item.line } else { start },
            end: if value.flow { item.end_line + 1 } else { end },
            body: Vec::new(),
        });
    }
    let end = list_end(text, key, value);
    let mut i = key.line + 1;
    while i < end {
        match commented_entry(&text.lines, i, end) {
            Some(e) => {
                i = e.end;
                out.push(e);
            }
            None => i += 1,
        }
    }
    out.sort_by_key(|e| e.start);
    out
}
