//! The proxy can file a failure in a routing group under the router's name, not the model,
//! so putting a model there must make the proxy forget what it remembers for that group:
//! a first save with its cooling off, then the real one.

use router_studio::api::{Request, Response, preview};
use router_studio::config::ListRef;
use router_studio::edit::Op;
use router_studio::fallback::Pick;
use router_studio::model::{Inventory, Origin};
use std::collections::BTreeMap;

const URL: &str = "http://127.0.0.1:8317/v1";

/// `r` has a first choice in `hub` and a backup in `spare`; `other` shares `hub`; `apart`
/// is a group `r` is not in; `upstream` is a real provider.
const CONFIG: &str = "config-version: 8
access:
  api-keys:
    - dummy-client-key
api-keys:
  openai-compatibility:
    - name: hub # the routers
      base-url: http://127.0.0.1:8317/v1
      keys:
        - api-key: dummy-client-key
      models:
        # daily
        - name: a
          alias: r # first
        - name: c
          alias: other
    - name: spare
      priority: -1
      base-url: http://127.0.0.1:8317/v1
      keys:
        - api-key: dummy-client-key
      models:
        - name: b # second
          alias: r
    - name: apart
      base-url: http://127.0.0.1:8317/v1
      keys:
        - api-key: dummy-client-key
      models:
        - name: d
          alias: elsewhere
    - name: upstream
      base-url: http://upstream.invalid/v1
      keys:
        - api-key: dummy-upstream-key
      models:
        - name: up-a
          alias: a
        - name: up-b
          alias: b
        - name: up-c
          alias: c
        - name: up-d
          alias: d
        - name: up-e
          alias: e
# end of file
";

const LINE: &str = "      disable-cooling: true";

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

fn run(yaml: &str, ops: Vec<Op>) -> Response {
    preview(&request(yaml, ops)).unwrap()
}

fn group(index: usize) -> ListRef {
    ListRef::Compat { group: index }
}

fn at(index: usize, model: &str) -> Pick {
    Pick {
        list: Some(group(index)),
        model: model.into(),
    }
}

fn levels(levels: Vec<Vec<Pick>>) -> Op {
    Op::SetLevels {
        router: "r".into(),
        levels,
        groups: vec![0, 1, 2],
        logins: BTreeMap::new(),
        base_url: URL.into(),
    }
}

/// `b` first, `a` second.
fn swap() -> Op {
    levels(vec![vec![at(1, "b")], vec![at(0, "a")]])
}

fn replace(list: usize, router: &str, model: &str, to: &str) -> Op {
    Op::ReplaceMember {
        list: group(list),
        router: router.into(),
        model: model.into(),
        to_list: group(list),
        to: to.into(),
    }
}

fn add(list: usize, router: &str, model: &str) -> Op {
    Op::AddMember {
        list: group(list),
        router: router.into(),
        model: model.into(),
    }
}

/// The provider groups that carry the line, by name.
fn quiet(yaml: &str) -> Vec<String> {
    let mut name = String::new();
    let mut out = Vec::new();
    for line in yaml.lines() {
        if let Some(found) = line.strip_prefix("    - name: ") {
            name = found.split(" #").next().unwrap().to_owned();
        }
        if line.trim() == "disable-cooling: true" {
            out.push(name.clone());
        }
    }
    out
}

/// The groups the first save turns cooling off in.
fn forgotten(r: &Response) -> Vec<String> {
    r.clear.as_deref().map(quiet).unwrap_or_default()
}

#[test]
fn a_new_order_first_saves_with_cooling_off_where_a_model_arrives() {
    let r = run(CONFIG, vec![swap()]);
    assert_eq!(r.cooling.forget, ["hub", "spare"]);
    assert_eq!(forgotten(&r), ["hub", "spare"]);
    // The first save is the change plus those lines; the second one is the change alone.
    let clear = r.clear.as_deref().unwrap();
    let without: Vec<&str> = clear.lines().filter(|l| *l != LINE).collect();
    assert_eq!(without, r.yaml.lines().collect::<Vec<_>>());
    assert_eq!(r.upload, r.yaml);
    assert!(quiet(&r.yaml).is_empty(), "nothing stays behind");
    assert!(!r.diff.iter().any(|l| l.text.contains("disable-cooling")));
    for comment in [
        "# the routers",
        "# daily",
        "# first",
        "# second",
        "# end of file",
    ] {
        assert!(
            clear.contains(comment) && r.yaml.contains(comment),
            "{comment}"
        );
    }
}

#[test]
fn only_groups_that_get_a_model_are_touched() {
    assert_eq!(
        forgotten(&run(CONFIG, vec![replace(0, "r", "a", "e")])),
        ["hub"]
    );
    assert_eq!(forgotten(&run(CONFIG, vec![add(1, "r", "e")])), ["spare"]);
    let on = |enabled| Op::SetMember {
        list: group(1),
        router: "r".into(),
        model: "b".into(),
        enabled,
    };
    let off = run(CONFIG, vec![on(false)]);
    assert!(off.changed && off.clear.is_none() && off.cooling.forget.is_empty());
    // Back on: it may have been remembered as failing meanwhile.
    assert_eq!(forgotten(&run(&off.yaml, vec![on(true)])), ["spare"]);
    let remove = Op::RemoveMember {
        list: group(1),
        router: "r".into(),
        model: "b".into(),
    };
    assert!(run(CONFIG, vec![remove]).clear.is_none());
    // A priority alone moves no model from where it failed.
    let priority = Op::SetGroup {
        group: 1,
        disabled: None,
        priority: Some(-2),
    };
    assert!(run(CONFIG, vec![priority]).clear.is_none());
    let same = run(
        CONFIG,
        vec![levels(vec![vec![at(0, "a")], vec![at(1, "b")]])],
    );
    assert!(!same.changed && same.clear.is_none());
}

#[test]
fn routers_that_hold_the_changed_one_are_forgotten_too() {
    let nested = CONFIG.replacen(
        "        - name: d\n          alias: elsewhere\n",
        "        - name: r\n          alias: top\n        - name: top\n          alias: roof\n",
        1,
    );
    let r = run(&nested, vec![replace(0, "r", "a", "e")]);
    assert_eq!(forgotten(&r), ["hub", "apart"]);
}

#[test]
fn a_replaced_login_model_is_forgotten_by_the_routers_above_only() {
    let login = CONFIG.replacen(
        "        - name: d\n          alias: elsewhere\n",
        "        - name: mine\n          alias: top\n",
        1,
    ) + "oauth:\n  model-alias:\n    kimi:\n      - name: old\n        alias: mine\n";
    let op = Op::ReplaceMember {
        list: ListRef::Oauth {
            channel: "kimi".into(),
        },
        router: "mine".into(),
        model: "old".into(),
        to_list: ListRef::Oauth {
            channel: "kimi".into(),
        },
        to: "new".into(),
    };
    assert_eq!(forgotten(&run(&login, vec![op])), ["apart"]);
}

#[test]
fn real_providers_and_new_groups_are_never_touched() {
    assert!(run(CONFIG, vec![add(3, "r", "up-z")]).clear.is_none());
    let flat = "config-version: 8
access:
  api-keys:
    - dummy-client-key
api-keys:
  openai-compatibility:
    - name: upstream
      base-url: http://upstream.invalid/v1
      models:
        - name: up-a
          alias: a
";
    let ops = vec![
        Op::CreateGroup {
            name: "routers".into(),
            base_url: URL.into(),
            priority: None,
        },
        add(1, "new", "a"),
    ];
    let r = run(flat, ops);
    assert!(r.changed && r.clear.is_none());
}

#[test]
fn a_group_that_chose_to_pause_gets_its_own_line_back() {
    let own = CONFIG.replacen(
        "    - name: hub # the routers\n",
        "    - name: hub # the routers\n      disable-cooling: false # keep\n",
        1,
    );
    let r = run(&own, vec![swap()]);
    assert_eq!(r.cooling.forget, ["hub", "spare"]);
    assert!(
        r.clear
            .as_deref()
            .unwrap()
            .contains("disable-cooling: true # keep")
    );
    assert!(r.yaml.contains("disable-cooling: false # keep"));
}

#[test]
fn nothing_is_needed_where_the_proxy_never_pauses() {
    let never = CONFIG.replacen(
        "config-version: 8\n",
        "config-version: 8\nrouting:\n  cooldown:\n    disable-cooling: true\n",
        1,
    );
    assert!(run(&never, vec![swap()]).clear.is_none());
    // A group's own setting wins over the global one, both ways.
    let one = never.replacen(
        "      priority: -1\n",
        "      priority: -1\n      disable-cooling: false\n",
        1,
    );
    assert_eq!(run(&one, vec![swap()]).cooling.forget, ["spare"]);
    let off = CONFIG.replacen(
        "      priority: -1\n",
        "      priority: -1\n      disable-cooling: true\n",
        1,
    );
    assert_eq!(run(&off, vec![swap()]).cooling.forget, ["hub"]);
}

#[test]
fn a_group_this_editor_cannot_edit_is_said_instead() {
    let inline = CONFIG.replacen(
        "    - name: apart\n      base-url: http://127.0.0.1:8317/v1\n      keys:\n        - api-key: dummy-client-key\n      models:\n        - name: d\n          alias: elsewhere\n",
        "    - {name: apart, base-url: 'http://127.0.0.1:8317/v1', models: [{name: r, alias: top}]}\n",
        1,
    );
    let r = run(&inline, vec![replace(0, "r", "a", "e")]);
    assert_eq!(r.cooling.forget, ["hub"]);
    assert_eq!(r.cooling.cannot, ["apart"]);
}

#[test]
fn a_rename_moves_no_model_and_forgets_nothing() {
    let nested = CONFIG.replacen(
        "        - name: d\n          alias: elsewhere\n",
        "        - name: r\n          alias: top\n",
        1,
    );
    let rename = Op::RenameRouter {
        router: "r".into(),
        to: "renamed".into(),
        references: vec![2],
    };
    let r = run(&nested, vec![rename]);
    assert!(r.changed && r.yaml.contains("alias: renamed"));
    assert!(r.clear.is_none(), "{:?}", r.cooling);
}

#[test]
fn removing_or_reordering_frees_the_routers_above_only() {
    let nested = CONFIG.replacen(
        "        - name: d\n          alias: elsewhere\n",
        "        - name: r\n          alias: top\n",
        1,
    );
    let remove = Op::RemoveMember {
        list: group(0),
        router: "r".into(),
        model: "a".into(),
    };
    assert_eq!(forgotten(&run(&nested, vec![remove])), ["apart"]);
    // A priority alone keeps every model where it was.
    let raise = Op::SetGroup {
        group: 1,
        disabled: None,
        priority: Some(2),
    };
    assert_eq!(forgotten(&run(&nested, vec![raise])), ["apart"]);
}

#[test]
fn the_line_goes_where_the_proxy_reads_it() {
    // Both hosts look a group's settings up by name: the first enabled one wins.
    let twins = CONFIG.replacen("    - name: spare\n", "    - name: HUB\n", 1);
    let r = run(&twins, vec![add(1, "r", "e")]);
    assert_eq!(r.cooling.forget, ["hub"]);
    let clear = r.clear.unwrap();
    assert_eq!(quiet(&clear), ["hub"]);
    // A real provider with the same name would lose its own pauses with it.
    let shared = CONFIG.replacen("    - name: upstream\n", "    - name: spare\n", 1);
    let r = run(&shared, vec![add(1, "r", "e")]);
    assert!(r.clear.is_none());
    assert_eq!(r.cooling.cannot, ["spare"]);
    // Without a name there is nothing to look up.
    let unnamed = CONFIG.replacen("    - name: spare\n      priority", "    - priority", 1);
    let r = run(&unnamed, vec![add(1, "r", "e")]);
    assert!(r.clear.is_none());
    assert_eq!(r.cooling.cannot, ["#2"]);
}

#[test]
fn undo_forgets_as_well() {
    let applied = run(CONFIG, vec![swap()]).yaml;
    let mut req = request(&applied, Vec::new());
    req.restore = Some(CONFIG.into());
    let undone = preview(&req).unwrap();
    assert_eq!(undone.yaml, CONFIG);
    assert_eq!(forgotten(&undone), ["hub", "spare"]);
}

#[test]
fn trailing_comments_are_not_doubled_by_either_save_on_the_rust_host() {
    let mut req = request(CONFIG, vec![swap()]);
    req.host_version = "cliproxy-rs-0.4.8".into();
    let r = preview(&req).unwrap();
    assert!(!r.upload.contains("# end of file"));
    assert!(!r.clear.unwrap().contains("# end of file"));
}
