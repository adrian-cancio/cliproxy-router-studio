//! A line diff that is safe to show: only lines known to carry no secrets are printed.

use crate::config;
use crate::model::public_url;
use crate::yaml;
use serde::Serialize;

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Line {
    /// `+`, `-`, ` `, or `@` between hunks.
    pub tag: char,
    pub text: String,
}

/// Keys whose value is safe to show.
const SHOWN: [&str; 9] = [
    "name",
    "alias",
    "fork",
    "force-mapping",
    "display-name",
    "priority",
    "disabled",
    "base-url",
    "weight",
];
const HIDDEN: &str = "•••";

fn mask(line: &str) -> String {
    let body = line.trim_start();
    // The editor's own note: it holds a router name, shown like any other.
    if body
        .strip_prefix(config::EMPTY)
        .is_some_and(|name| !name.contains('#'))
    {
        return line.to_owned();
    }
    let indent = &line[..line.len() - body.len()];
    let mut rest = body;
    let mut marker = String::new();
    if let Some(r) = rest.strip_prefix('#') {
        let r = r.strip_prefix('~').unwrap_or(r).trim_start();
        marker.push_str("# ");
        rest = r;
    }
    if let Some(r) = rest.strip_prefix("- ") {
        marker.push_str("- ");
        rest = r.trim_start();
    }
    // A trailing comment is free text and could hold anything.
    let note = rest.find(" #").map(|i| {
        let (keep, _) = rest.split_at(i);
        rest = keep.trim_end();
        " # …"
    });
    let shown = |text: String| format!("{indent}{marker}{text}{}", note.unwrap_or_default());
    if rest.is_empty() {
        return shown(String::new());
    }
    if rest.starts_with('{') {
        // An inline entry is shown only if every key in it is safe.
        let safe = yaml::parse(rest).ok().is_some_and(|n| {
            !n.entries().is_empty()
                && n.entries().iter().all(|(k, _)| {
                    k.as_str()
                        .is_some_and(|k| SHOWN.contains(&k) && k != "base-url")
                })
        });
        return shown(if safe { rest.into() } else { HIDDEN.into() });
    }
    let Some((key, value)) = rest.split_once(':') else {
        return shown(HIDDEN.into());
    };
    // `abc:def` without a space is one scalar (maybe a key), not a field.
    if !(value.is_empty() || value.starts_with([' ', '\t'])) {
        return shown(HIDDEN.into());
    }
    let value = value.trim();
    let identifier = !key.is_empty()
        && key
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c));
    if !identifier {
        return shown(HIDDEN.into());
    }
    if value.is_empty() || value == "[]" || value.starts_with('#') {
        return shown(format!(
            "{key}:{}{}",
            if value == "[]" { " " } else { "" },
            if value == "[]" { "[]" } else { "" }
        ));
    }
    match key {
        "base-url" => shown(format!(
            "{key}: {}",
            public_url(value.trim_matches(['"', '\'']))
        )),
        "traffic" if matches!(value, "true" | "false") => shown(rest.into()),
        k if SHOWN.contains(&k) => shown(rest.into()),
        _ => shown(format!("{key}: {HIDDEN}")),
    }
}

/// Changed lines with two lines of context.
pub fn diff(old: &[String], new: &[String]) -> Vec<Line> {
    let prefix = old.iter().zip(new).take_while(|(a, b)| a == b).count();
    let suffix = old[prefix..]
        .iter()
        .rev()
        .zip(new[prefix..].iter().rev())
        .take_while(|(a, b)| a == b)
        .count();
    let a = &old[prefix..old.len() - suffix];
    let b = &new[prefix..new.len() - suffix];

    let mut ops: Vec<(char, &String)> = old[..prefix].iter().map(|l| (' ', l)).collect();
    if a.len().saturating_mul(b.len()) > 16_000_000 {
        ops.extend(a.iter().map(|l| ('-', l)));
        ops.extend(b.iter().map(|l| ('+', l)));
    } else {
        let w = b.len() + 1;
        let mut lcs = vec![0u32; (a.len() + 1) * w];
        for i in (0..a.len()).rev() {
            for j in (0..b.len()).rev() {
                lcs[i * w + j] = if a[i] == b[j] {
                    lcs[(i + 1) * w + j + 1] + 1
                } else {
                    lcs[(i + 1) * w + j].max(lcs[i * w + j + 1])
                };
            }
        }
        let (mut i, mut j) = (0, 0);
        while i < a.len() || j < b.len() {
            if i < a.len() && j < b.len() && a[i] == b[j] {
                ops.push((' ', &a[i]));
                i += 1;
                j += 1;
            } else if i < a.len() && (j == b.len() || lcs[(i + 1) * w + j] >= lcs[i * w + j + 1]) {
                ops.push(('-', &a[i]));
                i += 1;
            } else {
                ops.push(('+', &b[j]));
                j += 1;
            }
        }
    }
    ops.extend(old[old.len() - suffix..].iter().map(|l| (' ', l)));

    let changed: Vec<usize> = (0..ops.len()).filter(|&i| ops[i].0 != ' ').collect();
    let mut out = Vec::new();
    let mut last: Option<usize> = None;
    for (i, (tag, line)) in ops.iter().enumerate() {
        if !changed.iter().any(|&c| c.abs_diff(i) <= 2) {
            continue;
        }
        if last.is_some_and(|l| l + 1 != i) {
            out.push(Line {
                tag: '@',
                text: String::new(),
            });
        }
        last = Some(i);
        out.push(Line {
            tag: *tag,
            text: mask(line),
        });
    }
    out
}

#[cfg(test)]
mod tests {
    use super::mask;

    #[test]
    fn secrets_never_show() {
        for line in [
            "    - api-key: sk-SECRET",
            "      # - api-key: sk-SECRET",
            "  secret-key: $2b$SECRET",
            "    Authorization: Bearer SECRET",
            "  - SECRET",
            "  - SECRET:tail",
            "# router-studio SECRET",
            "  # router-studio empty router: a # SECRET",
            "  keys: [{api-key: SECRET}]",
            "  - {name: a, api-key: SECRET}",
            "# old key SECRET",
            "# note: the key is SECRET",
            "  proxy-url: socks5://u:SECRET@host",
            "  - name: a # SECRET",
            "      traffic: SECRET",
            "      traffic: true SECRET",
            "  base-url: https://u:SECRET@host/v1?key=SECRET",
            "    SECRET",
        ] {
            assert!(!mask(line).contains("SECRET"), "{line} -> {}", mask(line));
        }
    }

    #[test]
    fn router_lines_stay_readable() {
        for line in [
            "        - name: a",
            "          alias: b",
            "      models: []",
            "      traffic: true",
            "      traffic: false",
            "      # - name: x",
            "  - {name: a, alias: b}",
            "      # router-studio empty router: core-router codex",
        ] {
            assert_eq!(mask(line), line);
        }
    }
}
