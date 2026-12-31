//! The Go host re-indents commented entries under the item above them. They are still
//! entries of their own: nothing done to that item may carry, bury or delete them.

use router_studio::api::{Request, Response, preview};
use router_studio::config::ListRef;
use router_studio::edit::Op;
use router_studio::fallback::Pick;
use router_studio::model::{Inventory, Origin};
use std::collections::BTreeMap;

const INDENTED: &str = "config-version: 8
access:
  api-keys:
    - dummy-client-key
api-keys:
  openai-compatibility:
    - name: hub
      base-url: http://127.0.0.1:8317/v1
      keys:
        - api-key: dummy-client-key
      models:
        - name: a
          alias: r
        - name: b
          alias: r
          # parked
          # - name: c
          #   alias: other
    - name: last
      base-url: https://far.example.invalid/v1
      keys: []
      models:
        - name: d
          alias: d
";

fn run(op: Op) -> Response {
    preview(&Request {
        yaml: INDENTED.into(),
        inventory: Inventory::default(),
        origin: Origin {
            host: "127.0.0.1".into(),
            port: "8317".into(),
        },
        ops: vec![op],
        disk: None,
        host_version: String::new(),
        restore: None,
    })
    .unwrap()
}

fn hub() -> ListRef {
    ListRef::Compat { group: 0 }
}

/// `other` still has its disabled member, in the group it was in.
fn untouched(r: &Response) {
    let other = r.view.routers.iter().find(|x| x.name == "other");
    let member = other.and_then(|o| o.members.first());
    assert!(
        member.is_some_and(|m| m.name == "c" && !m.enabled && m.list == hub()),
        "{}",
        r.yaml
    );
    assert!(
        r.yaml
            .contains("          # parked\n          # - name: c\n          #   alias: other\n"),
        "{}",
        r.yaml
    );
}

#[test]
fn removing_the_item_above_keeps_them() {
    untouched(&run(Op::RemoveMember {
        list: hub(),
        router: "r".into(),
        model: "b".into(),
    }));
}

#[test]
fn disabling_the_item_above_keeps_them() {
    untouched(&run(Op::SetMember {
        list: hub(),
        router: "r".into(),
        model: "b".into(),
        enabled: false,
    }));
}

#[test]
fn moving_the_item_above_to_a_backup_keeps_them() {
    let pick = |model: &str| Pick {
        list: Some(hub()),
        model: model.into(),
    };
    untouched(&run(Op::SetLevels {
        router: "r".into(),
        levels: vec![vec![pick("a")], vec![pick("b")]],
        groups: vec![0],
        logins: BTreeMap::new(),
        base_url: "http://127.0.0.1:8317/v1".into(),
    }));
}

/// The Go host also puts switched-off entries between the lines of an entry.
const SPLIT: &str = "config-version: 8
access:
  api-keys:
    - dummy-client-key
api-keys:
  openai-compatibility:
    - name: hub
      base-url: http://127.0.0.1:8317/v1
      keys:
        - api-key: dummy-client-key
      models:
        - name: a
          alias: r
        - name: b
          # parked
          # - name: c
          #   alias: other

          alias: r
";

fn on_split(op: Op) -> Response {
    let mut req = Request {
        yaml: SPLIT.into(),
        inventory: Inventory::default(),
        origin: Origin {
            host: "127.0.0.1".into(),
            port: "8317".into(),
        },
        ops: vec![op],
        disk: None,
        host_version: String::new(),
        restore: None,
    };
    let r = preview(&req).unwrap();
    req.yaml = r.yaml.clone();
    req.ops.clear();
    preview(&req).unwrap();
    assert!(r.yaml.contains("# parked"), "{}", r.yaml);
    r
}

fn members(r: &Response, router: &str) -> Vec<(String, bool)> {
    let found = r.view.routers.iter().find(|x| x.name == router);
    let mut out: Vec<_> = found
        .map(|x| {
            x.members
                .iter()
                .map(|m| (m.name.clone(), m.enabled))
                .collect()
        })
        .unwrap_or_default();
    out.sort();
    out
}

fn on(list: &[(&str, bool)]) -> Vec<(String, bool)> {
    list.iter().map(|(n, e)| ((*n).to_string(), *e)).collect()
}

#[test]
fn an_entry_found_inside_another_can_be_enabled() {
    let r = on_split(Op::SetMember {
        list: hub(),
        router: "other".into(),
        model: "c".into(),
        enabled: true,
    });
    assert_eq!(members(&r, "other"), on(&[("c", true)]), "{}", r.yaml);
    assert_eq!(
        members(&r, "r"),
        on(&[("a", true), ("b", true)]),
        "{}",
        r.yaml
    );
}

#[test]
fn a_member_added_after_it_does_not_split_the_entry() {
    let r = on_split(Op::AddMember {
        list: hub(),
        router: "other".into(),
        model: "d".into(),
    });
    assert_eq!(
        members(&r, "r"),
        on(&[("a", true), ("b", true)]),
        "{}",
        r.yaml
    );
    assert_eq!(
        members(&r, "other"),
        on(&[("c", false), ("d", true)]),
        "{}",
        r.yaml
    );
}

#[test]
fn removing_the_entry_around_it_keeps_it() {
    let r = on_split(Op::RemoveMember {
        list: hub(),
        router: "r".into(),
        model: "b".into(),
    });
    assert_eq!(members(&r, "other"), on(&[("c", false)]), "{}", r.yaml);
    assert_eq!(members(&r, "r"), on(&[("a", true)]), "{}", r.yaml);
}
