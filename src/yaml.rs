//! Comment-preserving YAML editing: a parse tree with line positions on top of the
//! original text. Edits replace whole lines or single scalars, so everything that is
//! not edited stays byte for byte.

use saphyr_parser::{Event, Parser, ScalarStyle};

#[derive(Debug, Clone)]
pub enum Kind {
    Scalar { value: String, plain: bool },
    Map(Vec<(Node, Node)>),
    Seq(Vec<Node>),
    Alias,
}

/// Lines are 0-based, columns count characters. `end_line`/`end_col` are inclusive of
/// the last line that carries part of the node.
#[derive(Debug, Clone)]
pub struct Node {
    pub line: usize,
    pub col: usize,
    pub end_line: usize,
    pub end_col: usize,
    pub flow: bool,
    pub anchored: bool,
    pub kind: Kind,
}

impl Node {
    pub fn get(&self, key: &str) -> Option<&Node> {
        self.entry(key).map(|(_, v)| v)
    }

    pub fn entry(&self, key: &str) -> Option<(&Node, &Node)> {
        match &self.kind {
            Kind::Map(m) => m
                .iter()
                .find(|(k, _)| k.as_str() == Some(key))
                .map(|(k, v)| (k, v)),
            _ => None,
        }
    }

    pub fn path(&self, path: &[&str]) -> Option<&Node> {
        path.iter().try_fold(self, |n, k| n.get(k))
    }

    pub fn items(&self) -> &[Node] {
        match &self.kind {
            Kind::Seq(s) => s,
            _ => &[],
        }
    }

    pub fn entries(&self) -> &[(Node, Node)] {
        match &self.kind {
            Kind::Map(m) => m,
            _ => &[],
        }
    }

    pub fn as_str(&self) -> Option<&str> {
        match &self.kind {
            Kind::Scalar { value, .. } => Some(value),
            _ => None,
        }
    }

    pub fn is_null(&self) -> bool {
        matches!(&self.kind, Kind::Scalar { value, plain: true }
            if matches!(value.as_str(), "" | "~" | "null" | "Null" | "NULL"))
    }

    pub fn text(&self, key: &str) -> String {
        self.get(key)
            .filter(|n| !n.is_null())
            .and_then(Node::as_str)
            .unwrap_or_default()
            .trim()
            .to_owned()
    }

    pub fn flag(&self, key: &str) -> bool {
        matches!(self.text(key).as_str(), "true" | "True" | "TRUE")
    }

    pub fn int(&self, key: &str) -> Option<i64> {
        self.text(key).parse().ok()
    }
}

/// The text as lines, without terminators. `crlf` restores Windows endings.
#[derive(Debug, Clone)]
pub struct Text {
    pub lines: Vec<String>,
    crlf: bool,
    final_newline: bool,
}

impl Text {
    pub fn new(src: &str) -> Self {
        let src = src.strip_prefix('\u{feff}').unwrap_or(src);
        let crlf = src.contains("\r\n");
        let src = src.replace("\r\n", "\n");
        let final_newline = src.is_empty() || src.ends_with('\n');
        let lines = src
            .strip_suffix('\n')
            .unwrap_or(&src)
            .split('\n')
            .map(str::to_owned)
            .collect();
        Self {
            lines: if src.is_empty() { Vec::new() } else { lines },
            crlf,
            final_newline,
        }
    }

    pub fn render(&self) -> String {
        let eol = if self.crlf { "\r\n" } else { "\n" };
        let mut out = self.lines.join(eol);
        if self.final_newline && !self.lines.is_empty() {
            out.push_str(eol);
        }
        out
    }

    pub fn parse(&self) -> Result<Node, String> {
        parse(&self.lines.join("\n"))
    }

    /// Index of the first line of the trailing column-0 comment block, or the line
    /// count when there is none. New top-level sections go before it.
    pub fn footer_start(&self) -> usize {
        let last = self
            .lines
            .iter()
            .rposition(|l| !l.trim().is_empty() && !l.starts_with('#'))
            .map_or(0, |i| i + 1);
        self.lines[last..]
            .iter()
            .position(|l| l.starts_with('#'))
            .map_or(self.lines.len(), |i| last + i)
    }
}

pub fn indent_of(line: &str) -> usize {
    line.chars().take_while(|c| *c == ' ').count()
}

pub fn is_comment_or_blank(line: &str) -> bool {
    let t = line.trim_start();
    t.is_empty() || t.starts_with('#')
}

/// Byte offset of character column `col`.
pub fn byte_col(line: &str, col: usize) -> usize {
    line.char_indices().nth(col).map_or(line.len(), |(i, _)| i)
}

/// A scalar as YAML text: plain when that reads back as the same string.
pub fn scalar(value: &str) -> String {
    let plain_start = value
        .chars()
        .next()
        .is_some_and(|c| c.is_ascii_alphanumeric() || c == '_' || c == '/');
    let plain = plain_start
        && !value.ends_with(' ')
        && !value.ends_with(':')
        && value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || " _-./:@()+".contains(c))
        && !value.contains(": ")
        && !matches!(
            value.to_ascii_lowercase().as_str(),
            "true" | "false" | "null" | "yes" | "no" | "on" | "off"
        )
        && value.parse::<f64>().is_err();
    if plain {
        value.to_owned()
    } else {
        serde_json::Value::String(value.to_owned()).to_string()
    }
}

pub fn parse(src: &str) -> Result<Node, String> {
    let lines: Vec<&str> = src.split('\n').collect();
    let mut events = Vec::new();
    for event in Parser::new_from_str(src) {
        let (event, span) = event.map_err(|e| format!("invalid YAML: {e}"))?;
        events.push((event, span));
    }
    let mut pos = 0;
    while pos < events.len()
        && matches!(
            events[pos].0,
            Event::StreamStart | Event::DocumentStart(_) | Event::Nothing
        )
    {
        pos += 1;
    }
    if pos >= events.len() || matches!(events[pos].0, Event::StreamEnd) {
        return Ok(Node {
            line: 0,
            col: 0,
            end_line: 0,
            end_col: 0,
            flow: false,
            anchored: false,
            kind: Kind::Map(Vec::new()),
        });
    }
    build(&events, &mut pos, &lines, 0)
}

type Events<'a> = [(Event<'a>, saphyr_parser::Span)];

fn build(events: &Events, pos: &mut usize, lines: &[&str], depth: usize) -> Result<Node, String> {
    if depth > 64 {
        return Err("YAML nested too deeply".into());
    }
    let (event, span) = events.get(*pos).ok_or("unexpected end of YAML")?;
    *pos += 1;
    let line = span.start.line().saturating_sub(1);
    let col = span.start.col();
    let at = |c: char| {
        lines
            .get(line)
            .and_then(|l| l.chars().nth(col))
            .is_some_and(|x| x == c)
    };
    let mut node = Node {
        line,
        col,
        end_line: line,
        end_col: col,
        flow: false,
        anchored: false,
        kind: Kind::Alias,
    };
    match event {
        Event::Scalar(value, style, anchor, _) => {
            let mut end_line = span.end.line().saturating_sub(1);
            let mut end_col = span.end.col();
            if end_col == 0 && end_line > line {
                end_line -= 1;
                end_col = lines.get(end_line).map_or(0, |l| l.chars().count());
            }
            node.end_line = end_line;
            node.end_col = end_col;
            node.anchored = *anchor != 0;
            node.kind = Kind::Scalar {
                value: value.to_string(),
                plain: *style == ScalarStyle::Plain,
            };
        }
        Event::Alias(_) => {
            node.end_col = span.end.col();
        }
        Event::SequenceStart(anchor, _) | Event::MappingStart(anchor, _) => {
            let seq = matches!(event, Event::SequenceStart(..));
            node.anchored = *anchor != 0;
            node.flow = at(if seq { '[' } else { '{' });
            let mut items = Vec::new();
            loop {
                match events.get(*pos).map(|e| &e.0) {
                    Some(Event::SequenceEnd | Event::MappingEnd) => break,
                    Some(_) => items.push(build(events, pos, lines, depth + 1)?),
                    None => return Err("unterminated YAML collection".into()),
                }
            }
            let end = events[*pos].1;
            *pos += 1;
            if node.flow {
                node.end_line = end.end.line().saturating_sub(1);
                node.end_col = end.end.col();
            } else if let Some(first) = items.first() {
                // Block collections start at their first child and end with their last.
                node.line = first.line;
                if !seq {
                    node.col = first.col;
                }
                if let Some(last) = items.iter().max_by_key(|n| (n.end_line, n.end_col)) {
                    node.end_line = last.end_line;
                    node.end_col = last.end_col;
                }
            }
            node.kind = if seq {
                Kind::Seq(items)
            } else {
                let mut pairs = Vec::new();
                let mut it = items.into_iter();
                while let (Some(k), Some(v)) = (it.next(), it.next()) {
                    pairs.push((k, v));
                }
                Kind::Map(pairs)
            };
        }
        _ => return Err("unsupported YAML construct".into()),
    }
    Ok(node)
}

/// The dash of block-sequence item `item`: (line, column).
pub fn dash_of(text: &Text, item: &Node) -> Result<(usize, usize), String> {
    let mut line = item.line;
    let mut before = text
        .lines
        .get(line)
        .map(|l| l.chars().take(item.col).collect::<String>())
        .unwrap_or_default();
    loop {
        let trimmed = before.trim_end();
        if let Some(head) = trimmed.strip_suffix('-') {
            return Ok((line, head.chars().count()));
        }
        if !trimmed.is_empty() || line == 0 {
            return Err(format!(
                "line {}: cannot locate the list item",
                item.line + 1
            ));
        }
        line -= 1;
        before = text.lines[line].clone();
        if before.trim_start().starts_with('#') {
            before.clear();
        }
    }
}

/// The line range `[start, end)` of a block item, including deeper-indented comments.
pub fn item_range(text: &Text, item: &Node) -> Result<(usize, usize, usize), String> {
    let (start, dash) = dash_of(text, item)?;
    let mut end = item.end_line + 1;
    while end < text.lines.len() {
        let l = &text.lines[end];
        if l.trim().is_empty() || indent_of(l) <= dash {
            break;
        }
        end += 1;
    }
    Ok((start, end, dash))
}
