//! Backup order with members whose priority the router cannot set: logins and providers.

use router_studio::api::{Request, preview};
use router_studio::config::ListRef;
use router_studio::edit::Op;
use router_studio::fallback::Pick;
use router_studio::model::{AuthFile, Inventory, Origin};
use std::collections::BTreeMap;

const MIXED: &str = "config-version: 8
oauth:
  model-alias:
    claude:
      # the big one
      - name: big
        alias: r
        fork: true # keep the name
        force-mapping: true
api-keys:
  openai-compatibility:
    - name: far
      priority: 5
      base-url: https://far.example.invalid/v1
      keys: []
      models:
        - name: up
          alias: s
    - name: farther
      base-url: https://farther.example.invalid/v1
      keys: []
      models:
        - name: low
          alias: s
";

fn request(ops: Vec<Op>, login_priority: i64) -> Request {
    Request {
        yaml: MIXED.into(),
        inventory: Inventory {
            files: vec![AuthFile {
                provider: "claude".into(),
                models: vec!["big".into(), "r".into()],
                priority: login_priority,
                ..AuthFile::default()
            }],
            catalogs: Default::default(),
        },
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

fn pick(list: Option<ListRef>, model: &str) -> Pick {
    Pick {
        list,
        model: model.into(),
    }
}

fn claude() -> Option<ListRef> {
    Some(ListRef::Oauth {
        channel: "claude".into(),
    })
}

fn levels(router: &str, levels: Vec<Vec<Pick>>) -> Op {
    Op::SetLevels {
        router: router.into(),
        levels,
        groups: vec![],
        logins: BTreeMap::new(),
        base_url: "http://127.0.0.1:8317/v1".into(),
    }
}

#[test]
fn a_login_stays_first_and_the_backup_goes_below_it() {
    let op = levels(
        "r",
        vec![vec![pick(claude(), "big")], vec![pick(None, "cheap")]],
    );
    let r = preview(&request(vec![op], 0)).unwrap();
    assert!(
        r.yaml
            .contains("      - name: big\n        alias: r\n        fork: true # keep the name\n")
    );
    assert_eq!(r.view.groups[2].priority, -1);
}

/// The router is served by two logins.
fn two_logins() -> String {
    MIXED.replace(
        "api-keys:\n",
        "    codex:\n      - name: small\n        alias: r\n        fork: true\napi-keys:\n",
    )
}

fn codex() -> Option<ListRef> {
    Some(ListRef::Oauth {
        channel: "codex".into(),
    })
}

/// codex first, claude demoted below it.
fn swapped() -> Op {
    levels(
        "r",
        vec![vec![pick(codex(), "small")], vec![pick(claude(), "big")]],
    )
}

fn with_yaml(yaml: String, op: Op) -> Result<router_studio::api::Response, String> {
    let mut req = request(vec![op], 0);
    req.yaml = yaml;
    preview(&req)
}

fn priority_of(r: &router_studio::api::Response, router: &str, model: &str) -> i64 {
    let router = r.view.routers.iter().find(|x| x.name == router).unwrap();
    router
        .members
        .iter()
        .find(|m| m.name == model && m.enabled)
        .unwrap()
        .priority
}

#[test]
fn a_new_first_choice_goes_above_the_login_which_stays_put() {
    let op = levels(
        "r",
        vec![vec![pick(None, "cheap")], vec![pick(claude(), "big")]],
    );
    let r = preview(&request(vec![op], 0)).unwrap();
    assert!(
        r.yaml.contains("      # the big one\n      - name: big\n"),
        "{}",
        r.yaml
    );
    assert_eq!(priority_of(&r, "r", "cheap"), 1);
    assert_eq!(priority_of(&r, "r", "big"), 0);
}

#[test]
fn a_login_demoted_to_backup_moves_into_a_routing_group() {
    let r = with_yaml(two_logins(), swapped()).unwrap();
    assert_eq!(priority_of(&r, "r", "small"), 0);
    assert_eq!(priority_of(&r, "r", "big"), -1);
    assert!(
        r.yaml.contains("# the big one") && r.yaml.contains("# keep the name"),
        "{}",
        r.yaml
    );
    assert!(!r.yaml.contains("force-mapping"), "{}", r.yaml);
}

#[test]
fn a_login_with_its_own_priority_is_read_at_that_level() {
    let r = preview(&request(vec![], 7)).unwrap();
    let router = r.view.routers.iter().find(|x| x.name == "r").unwrap();
    assert_eq!(router.members[0].priority, 7);
}

fn far(group: usize, model: &str) -> Pick {
    pick(Some(ListRef::Compat { group }), model)
}

#[test]
fn providers_that_only_serve_the_router_can_swap_priorities() {
    let same = levels("s", vec![vec![far(0, "up")], vec![far(1, "low")]]);
    assert!(!preview(&request(vec![same], 0)).unwrap().changed);
    let swapped = levels("s", vec![vec![far(1, "low")], vec![far(0, "up")]]);
    let r = preview(&request(vec![swapped], 0)).unwrap();
    assert_eq!(
        (r.view.groups[0].priority, r.view.groups[1].priority),
        (0, 5),
        "{}",
        r.yaml
    );
}

/// MIXED with providers that also serve router `t`, so their priority is not ours.
fn shared(groups: &[&str]) -> String {
    groups.iter().fold(MIXED.to_owned(), |yaml, model| {
        let one = format!("        - name: {model}\n          alias: s\n");
        yaml.replace(
            &one,
            &format!("{one}        - name: {model}\n          alias: t\n"),
        )
    })
}

#[test]
fn a_provider_shared_with_another_router_keeps_its_priority() {
    let swapped = levels("s", vec![vec![far(1, "low")], vec![far(0, "up")]]);
    let mut req = request(vec![swapped.clone()], 0);
    req.yaml = shared(&["up"]);
    // The other provider is ours alone, so it moves above the shared one.
    let r = preview(&req).unwrap();
    assert_eq!(
        (r.view.groups[0].priority, r.view.groups[1].priority),
        (5, 6),
        "{}",
        r.yaml
    );
    let mut req = request(vec![swapped], 0);
    req.yaml = shared(&["up", "low"]);
    let e = preview(&req).unwrap_err();
    assert!(e.contains("set by its provider"), "{e}");
}

#[test]
fn a_backup_below_a_provider_is_placed_under_its_priority() {
    let op = levels(
        "s",
        vec![
            vec![far(0, "up")],
            vec![far(1, "low")],
            vec![pick(None, "z")],
        ],
    );
    let r = preview(&request(vec![op], 0)).unwrap();
    assert_eq!(r.view.groups[2].priority, -1);
}

#[test]
fn comments_leave_with_the_last_entry_of_a_login_channel() {
    let r = with_yaml(two_logins(), swapped()).unwrap();
    let channel = r.yaml.split("    claude:").nth(1).unwrap();
    let left = channel.split("    codex:").next().unwrap();
    assert!(!left.contains('#'), "comments left behind:\n{}", r.yaml);
}

#[test]
fn a_login_model_another_alias_hides_is_not_moved() {
    let yaml = two_logins().replace(
        "        force-mapping: true\n",
        "        force-mapping: true\n      - name: big\n        alias: solo\n",
    );
    let e = with_yaml(yaml, swapped()).unwrap_err();
    assert!(e.contains("solo"), "{e}");
}

#[test]
fn only_the_logins_that_must_move_do() {
    let op = levels(
        "r",
        vec![
            vec![pick(None, "cheap")],
            vec![pick(claude(), "big")],
            vec![pick(codex(), "small")],
        ],
    );
    let r = with_yaml(two_logins(), op).unwrap();
    assert_eq!(priority_of(&r, "r", "cheap"), 1);
    assert_eq!(priority_of(&r, "r", "big"), 0);
    assert_eq!(priority_of(&r, "r", "small"), -1);
    assert!(
        r.yaml.contains("      # the big one\n      - name: big\n"),
        "{}",
        r.yaml
    );
}

/// Members of one level only take turns for sure when one list holds them: with
/// `fill-first`, only one of two lists of the same priority gets traffic.
#[test]
fn members_that_share_a_level_are_gathered_in_one_group() {
    let op = levels("r", vec![vec![pick(claude(), "big"), pick(None, "cheap")]]);
    let r = preview(&request(vec![op], 0)).unwrap();
    let router = r.view.routers.iter().find(|x| x.name == "r").unwrap();
    let lists: Vec<_> = router.members.iter().map(|m| m.list.clone()).collect();
    assert_eq!(lists.len(), 2, "{}", r.yaml);
    assert_eq!(lists[0], lists[1], "{}", r.yaml);
    assert!(r.yaml.contains("# the big one"), "{}", r.yaml);
}

/// A second entry of one login alias is ignored by the proxy; moving the first
/// must not bring it to life.
#[test]
fn an_ignored_login_entry_stays_ignored_when_the_used_one_moves() {
    let yaml = two_logins().replace(
        "        force-mapping: true\n",
        "        force-mapping: true\n      - name: spare\n        alias: r\n",
    );
    let r = with_yaml(yaml, swapped()).unwrap();
    let router = r.view.routers.iter().find(|x| x.name == "r").unwrap();
    let on: Vec<_> = router
        .members
        .iter()
        .filter(|m| m.enabled)
        .map(|m| m.name.as_str())
        .collect();
    assert!(!on.contains(&"spare"), "{on:?}\n{}", r.yaml);
    assert!(r.yaml.contains("name: spare"), "{}", r.yaml);
}

/// A provider's model id means nothing to a routing group: its entry never moves.
#[test]
fn a_provider_entry_stays_with_its_provider_when_a_member_joins_its_level() {
    let op = levels(
        "s",
        vec![vec![pick(None, "z"), far(0, "up")], vec![far(1, "low")]],
    );
    let r = preview(&request(vec![op], 0)).unwrap();
    let router = r.view.routers.iter().find(|x| x.name == "s").unwrap();
    let up = router.members.iter().find(|m| m.name == "up").unwrap();
    assert_eq!(up.list, ListRef::Compat { group: 0 }, "{}", r.yaml);
    assert_eq!(priority_of(&r, "s", "z"), priority_of(&r, "s", "up"));
}

#[test]
fn two_models_of_one_provider_cannot_be_split_into_another_group() {
    let yaml = MIXED.replace(
        "        - name: up\n          alias: s\n",
        "        - name: up\n          alias: s\n        - name: up2\n          alias: s\n",
    );
    for order in [
        vec![vec![far(0, "up")], vec![far(0, "up2")], vec![far(1, "low")]],
        vec![vec![far(0, "up2")], vec![far(0, "up")], vec![far(1, "low")]],
    ] {
        let mut req = request(vec![levels("s", order)], 0);
        req.yaml = yaml.clone();
        let e = preview(&req).map(|r| r.yaml).unwrap_err();
        assert!(e.contains("set by its provider"), "{e}");
    }
}
