//! What the page asks the plugin to do: analyse a config and preview staged edits.
//! Pure functions of the request; nothing is stored, logged or sent anywhere.

use crate::cooling::{self, Cooling};
use crate::diff::{self, Line};
use crate::edit::{self, Op};
use crate::model::{self, Inventory, Origin, View};
use crate::yaml::Text;
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
pub struct Request {
    pub yaml: String,
    #[serde(default)]
    pub inventory: Inventory,
    #[serde(default)]
    pub origin: Origin,
    #[serde(default)]
    pub ops: Vec<Op>,
    /// The file exactly as stored, when it differs from `yaml`.
    #[serde(default)]
    pub disk: Option<String>,
    /// The proxy's `X-CPA-Version` header.
    #[serde(default)]
    pub host_version: String,
    /// Undo: put this earlier config back instead of applying `ops`.
    #[serde(default)]
    pub restore: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct Response {
    /// The view of the config with the staged edits applied.
    pub view: View,
    /// The full config expected on disk after saving.
    pub yaml: String,
    /// The body to upload to the management API to get `yaml`.
    pub upload: String,
    pub changed: bool,
    pub diff: Vec<Line>,
    /// The failures the proxy remembers that this change must make it drop.
    pub cooling: Cooling,
    /// The body to upload before `upload` for that, if any.
    pub clear: Option<String>,
}

pub fn preview(req: &Request) -> Result<Response, String> {
    let before = Text::new(&req.yaml);
    before.parse()?;
    let mut after = before.clone();
    for (i, op) in req.ops.iter().enumerate() {
        edit::apply(&mut after, op).map_err(|e| format!("change {}: {e}", i + 1))?;
        after
            .parse()
            .map_err(|e| format!("change {} would break the config: {e}", i + 1))?;
    }
    if let Some(old) = &req.restore {
        after = Text::new(old);
        after.parse()?;
    }
    let changed = after.lines != before.lines;
    let yaml = if changed {
        after.render()
    } else {
        req.yaml.clone()
    };
    let disk = Text::new(req.disk.as_deref().unwrap_or(&req.yaml));
    // The logins still list the names of routers these changes remove or switch off.
    let mut view = model::analyze(&after, &req.inventory, &req.origin)?;
    if changed {
        let names = |v: &View| -> Vec<String> {
            let on = v
                .routers
                .iter()
                .filter(|r| r.enabled && !r.members.is_empty());
            on.map(|r| r.name.clone()).collect()
        };
        let kept = names(&view);
        let mut gone = names(&model::analyze(&before, &req.inventory, &req.origin)?);
        gone.retain(|n| !kept.contains(n));
        if !gone.is_empty() {
            let mut inventory = req.inventory.clone();
            for file in &mut inventory.files {
                file.models.retain(|m| !gone.contains(m));
            }
            view = model::analyze(&after, &inventory, &req.origin)?;
        }
    }
    // The Go host deletes a login channel with nothing switched on, comments and all,
    // whenever it saves its own config.
    if !req.host_version.is_empty() && !req.host_version.starts_with("cliproxy-rs") {
        view.warnings.extend(model::parked_alone(&after)?);
    }
    let (cooling, clear) = if changed {
        cooling::plan(&before, &after, &req.origin, &req.ops)?
    } else {
        Default::default()
    };
    let clear = clear
        .map(|c| upload_body(&disk, &c, &c.render(), &req.host_version))
        .transpose()?;
    Ok(Response {
        cooling,
        clear,
        view,
        diff: diff::diff(&before.lines, &after.lines),
        upload: upload_body(&disk, &after, &yaml, &req.host_version)?,
        yaml,
        changed,
    })
}

/// The trailing column-0 comment lines of a file, blank lines skipped.
fn footer(text: &Text) -> Vec<&String> {
    let last = text
        .lines
        .iter()
        .rposition(|l| !l.trim().is_empty() && !l.starts_with('#'))
        .map_or(0, |i| i + 1);
    text.lines[last..]
        .iter()
        .filter(|l| l.starts_with('#'))
        .collect()
}

/// cliproxy-rs 0.4.8 appends the stored file's trailing comments to every YAML
/// upload, so leave them out of the body or each save would duplicate them.
fn upload_body(disk: &Text, after: &Text, yaml: &str, host: &str) -> Result<String, String> {
    let kept = footer(disk);
    if !host.starts_with("cliproxy-rs") || kept.is_empty() {
        return Ok(yaml.to_owned());
    }
    let mut body = after.clone();
    let new = footer(after);
    if new.len() < kept.len() || new[new.len() - kept.len()..] != kept[..] {
        return Err(
            "this change touches the comments at the very end of the file, which this \
                    proxy version cannot save correctly; edit the file by hand"
                .into(),
        );
    }
    let mut drop = kept.len();
    while drop > 0 {
        match body.lines.pop() {
            Some(l) if l.starts_with('#') => drop -= 1,
            Some(_) => {}
            None => break,
        }
    }
    Ok(body.render())
}
