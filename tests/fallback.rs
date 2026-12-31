//! Backup order: levels become the only ordered fallback native routing has.

use router_studio::api::{Request, Response, preview};
use router_studio::config::ListRef;
use router_studio::edit::Op;
use router_studio::fallback::Pick;
use router_studio::model::{Inventory, Origin};
use serde_json::json;
use std::collections::BTreeMap;

const URL: &str = "http://127.0.0.1:8317/v1";

/// `r` holds two models in one group; `other` shares that group.
const FLAT: &str = "config-version: 8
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
        # daily
        - name: a
          alias: r # first
        - name: b # second
          alias: r
        - name: c
          alias: other
        # - name: d
        #   alias: r
# end of file
";

fn request(yaml: &str, ops: Vec<Op>) -> Request {
    Request {
        yaml: yaml.into(),
        inventory: Inventory::default(),
        origin: Origin {
            host: "127.0.0.1".into(),
            port: "8317".into(),
        },
        ops,
        disk: None,
        host_version: String::new(),
        restore: None,
    }
}

fn run(yaml: &str, op: Op) -> Response {
    preview(&request(yaml, vec![op])).unwrap()
}

fn at(group: usize, model: &str) -> Pick {
    Pick {
        list: Some(ListRef::Compat { group }),
        model: model.into(),
    }
}

fn new(model: &str) -> Pick {
    Pick {
        list: None,
        model: model.into(),
    }
}

fn levels(router: &str, groups: &[usize], levels: Vec<Vec<Pick>>) -> Op {
    Op::SetLevels {
        router: router.into(),
        levels,
        groups: groups.to_vec(),
        logins: BTreeMap::new(),
        base_url: URL.into(),
    }
}

/// `(model, priority)` of the enabled members of `router`, best first.
fn order(r: &Response, router: &str) -> Vec<(String, i64)> {
    let router = r.view.routers.iter().find(|x| x.name == router).unwrap();
    let mut out: Vec<_> = router
        .members
        .iter()
        .filter(|m| m.enabled)
        .map(|m| (m.name.clone(), m.priority))
        .collect();
    out.sort_by_key(|(name, p)| (-p, name.clone()));
    out
}

fn pairs(list: &[(&str, i64)]) -> Vec<(String, i64)> {
    list.iter().map(|(n, p)| ((*n).to_string(), *p)).collect()
}

fn keeps_comments(before: &str, after: &str) {
    for c in before.lines().filter_map(|l| l.find('#').map(|i| &l[i..])) {
        assert!(after.contains(c), "lost {c:?} in\n{after}");
    }
}

#[test]
fn a_backup_level_gets_its_own_group_and_leaves_the_shared_one_alone() {
    let r = run(
        FLAT,
        levels("r", &[0], vec![vec![at(0, "a")], vec![at(0, "b")]]),
    );
    assert_eq!(order(&r, "r"), pairs(&[("a", 0), ("b", -1)]));
    assert_eq!(order(&r, "other"), pairs(&[("c", 0)]));
    assert_eq!(r.view.groups.len(), 2);
    assert_eq!(r.view.groups[0].priority, 0);
    assert_eq!(r.view.groups[1].name, "routers-backup");
    assert_eq!(r.view.groups[1].priority, -1);
    keeps_comments(FLAT, &r.yaml);
    assert!(r.yaml.contains("- name: b # second"), "{}", r.yaml);
    assert!(r.yaml.ends_with("# end of file\n"), "{}", r.yaml);
}

#[test]
fn an_order_that_already_holds_changes_nothing() {
    let r = run(FLAT, levels("r", &[0], vec![vec![at(0, "a"), at(0, "b")]]));
    assert!(!r.changed, "{}", r.yaml);
}

#[test]
fn going_back_to_no_backup_reunites_the_members_and_keeps_comments() {
    let split = run(
        FLAT,
        levels("r", &[0], vec![vec![at(0, "a")], vec![at(0, "b")]]),
    )
    .yaml;
    let r = run(
        &split,
        levels("r", &[0, 1], vec![vec![at(0, "a"), at(1, "b")]]),
    );
    assert_eq!(order(&r, "r"), pairs(&[("a", 0), ("b", 0)]));
    keeps_comments(FLAT, &r.yaml);
}

#[test]
fn swapping_reuses_the_two_priorities_and_creates_nothing() {
    let split = run(
        FLAT,
        levels("r", &[0], vec![vec![at(0, "a")], vec![at(0, "b")]]),
    )
    .yaml;
    let r = run(
        &split,
        levels("r", &[0, 1], vec![vec![at(1, "b")], vec![at(0, "a")]]),
    );
    assert_eq!(order(&r, "r"), pairs(&[("b", 0), ("a", -1)]));
    assert_eq!(order(&r, "other"), pairs(&[("c", 0)]));
    assert_eq!(r.view.groups.len(), 2);
}

#[test]
fn new_members_join_the_level_and_existing_groups_are_reused() {
    let split = run(
        FLAT,
        levels("r", &[0], vec![vec![at(0, "a")], vec![at(0, "b")]]),
    )
    .yaml;
    let r = run(
        &split,
        levels("other", &[0, 1], vec![vec![at(0, "c")], vec![new("e")]]),
    );
    assert_eq!(order(&r, "other"), pairs(&[("c", 0), ("e", -1)]));
    assert_eq!(order(&r, "r"), pairs(&[("a", 0), ("b", -1)]));
    assert_eq!(r.view.groups.len(), 2);
}

#[test]
fn disabled_members_stay_where_they_are() {
    let r = run(
        FLAT,
        levels("r", &[0], vec![vec![at(0, "b")], vec![at(0, "a")]]),
    );
    assert!(
        r.yaml
            .contains("        # - name: d\n        #   alias: r\n"),
        "{}",
        r.yaml
    );
    assert_eq!(order(&r, "r"), pairs(&[("b", 0), ("a", -1)]));
}

#[test]
fn every_member_must_be_placed_once() {
    for bad in [
        vec![vec![at(0, "a")]],
        vec![vec![at(0, "a"), at(0, "b")], vec![at(0, "a")]],
        vec![vec![at(0, "a"), at(0, "b")], vec![]],
        vec![vec![at(0, "a"), at(0, "b")], vec![new("a")]],
    ] {
        assert!(preview(&request(FLAT, vec![levels("r", &[0], bad)])).is_err());
    }
}

#[test]
fn the_op_reads_from_json_and_hides_secrets() {
    let op: Op = serde_json::from_value(json!({
        "op": "set_levels", "router": "r", "groups": [0], "base_url": URL,
        "levels": [[{"list": {"kind": "compat", "group": 0}, "model": "a"}],
                   [{"list": {"kind": "compat", "group": 0}, "model": "b"}]],
    }))
    .unwrap();
    let r = run(FLAT, op);
    assert!(
        !serde_json::to_string(&r.diff)
            .unwrap()
            .contains("dummy-client-key")
    );
}

#[test]
fn an_empty_router_can_be_given_an_order() {
    let yaml = FLAT.replace(
        "        - name: c\n          alias: other\n",
        "        - name: c\n          alias: other\n        # router-studio empty router: gone\n",
    );
    let r = run(
        &yaml,
        levels("gone", &[0], vec![vec![new("x")], vec![new("y")]]),
    );
    assert_eq!(order(&r, "gone"), pairs(&[("x", 0), ("y", -1)]));
    assert!(!r.yaml.contains("empty router"), "{}", r.yaml);
}

/// `a` is the first choice and also, with its own comment, the last resort.
const TWICE: &str = "config-version: 8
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
    - name: low
      priority: -1
      base-url: http://127.0.0.1:8317/v1
      keys:
        - api-key: dummy-client-key
      models:
        - name: b
          alias: r
        - name: a # last resort
          alias: r
";

#[test]
fn a_model_on_two_levels_can_go_back_to_no_backup() {
    let all = vec![vec![at(0, "a"), at(1, "b"), at(1, "a")]];
    let r = run(TWICE, levels("r", &[0, 1], all));
    assert_eq!(order(&r, "r"), pairs(&[("a", 0), ("b", 0)]));
    // The extra copy is switched off, not thrown away.
    assert!(r.yaml.contains("# - name: a # last resort"), "{}", r.yaml);
}

#[test]
fn a_level_can_take_a_copy_it_already_has() {
    let both = vec![vec![at(1, "b")], vec![at(0, "a"), at(1, "a")]];
    let r = run(TWICE, levels("r", &[0, 1], both));
    let got = order(&r, "r");
    assert_eq!(got.len(), 2, "{got:?}\n{}", r.yaml);
    assert!(
        got[0].0 == "b" && got[1].0 == "a" && got[0].1 > got[1].1,
        "{got:?}"
    );
}

#[test]
fn a_switched_off_member_added_as_a_backup_is_switched_on_again() {
    let split = run(
        FLAT,
        levels("r", &[0], vec![vec![at(0, "a")], vec![at(0, "b")]]),
    )
    .yaml;
    let yaml = split.replace(
        "        - name: b # second\n          alias: r\n",
        "        - name: b # second\n          alias: r\n        # - name: e # spare\n        #   alias: r\n",
    );
    assert_ne!(yaml, split, "{split}");
    let r = run(
        &yaml,
        levels(
            "r",
            &[0, 1],
            vec![vec![at(0, "a")], vec![at(1, "b"), new("e")]],
        ),
    );
    assert_eq!(order(&r, "r"), pairs(&[("a", 0), ("b", -1), ("e", -1)]));
    assert!(r.yaml.contains("- name: e # spare"), "{}", r.yaml);
    assert!(!r.yaml.contains("# - name: e"), "{}", r.yaml);
}
