use router_studio::api::{Request, Response, preview};
use router_studio::config::ListRef;
use router_studio::edit::Op;
use router_studio::model::{AuthFile, Inventory, Origin};
use serde_json::json;

const HOME: &str = include_str!("fixtures/two-level.yaml");
const WEIRD: &str = include_str!("fixtures/weird.yaml");

fn inventory() -> Inventory {
    let file = |provider: &str, models: &[&str]| AuthFile {
        provider: provider.into(),
        disabled: false,
        priority: 0,
        models: models.iter().map(|m| (*m).to_string()).collect(),
    };
    Inventory {
        files: vec![
            file(
                "claude",
                &["claude-opus-5", "core-router-claude", "claude-sonnet-5"],
            ),
            file("codex", &["gpt-5.5", "core-router-codex"]),
            file("antigravity", &["gemini-3-pro", "core-router-gemini"]),
        ],
        catalogs: Default::default(),
    }
}

fn run(yaml: &str, ops: Vec<Op>) -> Result<Response, String> {
    preview(&request(yaml, ops))
}

fn request(yaml: &str, ops: Vec<Op>) -> Request {
    Request {
        yaml: yaml.into(),
        inventory: inventory(),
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

fn engine() -> ListRef {
    ListRef::Compat { group: 0 }
}

fn member(list: ListRef, router: &str, model: &str, enabled: bool) -> Op {
    Op::SetMember {
        list,
        router: router.into(),
        model: model.into(),
        enabled,
    }
}

fn add(list: ListRef, router: &str, model: &str) -> Op {
    Op::AddMember {
        list,
        router: router.into(),
        model: model.into(),
    }
}

fn comments(text: &str) -> Vec<String> {
    text.lines()
        .filter_map(|l| l.find('#').map(|i| l[i..].to_owned()))
        .collect()
}

/// Every line of `a` is in `b`, in order, except the ones listed.
fn kept(a: &str, b: &str, except: &[&str]) {
    let mut rest = b.lines();
    for line in a.lines().filter(|l| !except.contains(&l.trim())) {
        assert!(rest.any(|x| x == line), "lost or moved: {line:?}\n{b}");
    }
}

fn router<'a>(r: &'a Response, name: &str) -> &'a router_studio::model::Router {
    r.view
        .routers
        .iter()
        .find(|x| x.name == name)
        .unwrap_or_else(|| panic!("no router {name}: {:?}", r.view.routers))
}

fn members(r: &Response, name: &str) -> Vec<(String, bool, &'static str)> {
    router(r, name)
        .members
        .iter()
        .map(|m| (m.name.clone(), m.enabled, m.status))
        .collect()
}

fn warned(r: &Response, code: &str, name: &str) -> bool {
    r.view
        .warnings
        .iter()
        .any(|w| w.code == code && w.router == name)
}

#[test]
fn reads_a_two_level_setup() {
    let r = run(HOME, vec![]).unwrap();
    assert!(!r.changed);
    assert_eq!(r.yaml, HOME, "no change must be byte identical");
    let names: Vec<_> = r.view.routers.iter().map(|r| r.name.as_str()).collect();
    for n in [
        "core-router",
        "core-router-fb",
        "core-router-claude",
        "core-router-codex",
        "core-router-gemini",
    ] {
        assert!(names.contains(&n), "{names:?}");
    }
    assert_eq!(
        members(&r, "core-router"),
        [
            ("core-router-claude".into(), true, "router"),
            ("core-router-gemini".into(), true, "router"),
            // A commented-out member is shown, as disabled, in file order.
            ("core-router-codex".into(), false, "disabled"),
        ]
    );
    // A leftover comment that duplicates an active member is not listed twice.
    assert_eq!(members(&r, "core-router-fb").len(), 4);
    assert_eq!(
        members(&r, "core-router-fb")[3],
        ("grok-4.7".into(), true, "ok")
    );
    assert_eq!(
        members(&r, "core-router-claude"),
        [("claude-opus-5".into(), true, "ok")]
    );
    assert!(warned(&r, "single", "core-router-claude"));
    assert!(warned(&r, "disabled", "core-router"));
    assert!(!warned(&r, "single", "core-router"));
    assert_eq!(r.view.settings.strategy, "weighted-round-robin");
    assert!(r.view.settings.session_affinity);
}

#[test]
fn add_disable_enable_remove_keep_every_other_line() {
    let r = run(HOME, vec![add(engine(), "core-router", "grok-4.7")]).unwrap();
    kept(HOME, &r.yaml, &[]);
    assert_eq!(comments(&r.yaml), comments(HOME));
    assert!(
        r.yaml
            .contains("        - name: grok-4.7\n          alias: core-router\n")
    );

    let off = run(
        HOME,
        vec![member(engine(), "core-router", "core-router-gemini", false)],
    )
    .unwrap();
    assert!(
        off.yaml.contains(
            "        # - name: core-router-gemini # fast one\n        #   alias: core-router\n"
        ),
        "{}",
        off.yaml
    );
    assert_eq!(
        members(&off, "core-router")[1],
        ("core-router-gemini".into(), false, "disabled")
    );
    // Restorable from the file alone, so from any browser; and back to the same bytes.
    let on = run(
        &off.yaml,
        vec![member(engine(), "core-router", "core-router-gemini", true)],
    )
    .unwrap();
    assert_eq!(on.yaml, HOME);

    let gone = run(
        HOME,
        vec![Op::RemoveMember {
            list: engine(),
            router: "core-router".into(),
            model: "core-router-gemini".into(),
        }],
    )
    .unwrap();
    kept(
        HOME,
        &gone.yaml,
        &[
            "- name: core-router-gemini # fast one",
            "alias: core-router",
        ],
    );
    assert!(gone.yaml.contains("# daily driver"));
    assert!(
        gone.yaml
            .contains("        # - name: core-router-codex\n        #   alias: core-router-fb\n")
    );
}

#[test]
fn hand_commented_member_can_be_enabled() {
    let r = run(
        HOME,
        vec![member(engine(), "core-router", "core-router-codex", true)],
    )
    .unwrap();
    assert!(
        r.yaml
            .contains("        - name: core-router-codex\n          alias: core-router\n"),
        "{}",
        r.yaml
    );
    // Enabling what is already active changes nothing, leftover comment or not.
    let r = run(
        HOME,
        vec![member(
            engine(),
            "core-router-fb",
            "core-router-codex",
            true,
        )],
    )
    .unwrap();
    assert_eq!(r.yaml, HOME);
    let r = run(
        HOME,
        vec![member(
            engine(),
            "core-router-fb",
            "core-router-codex",
            false,
        )],
    )
    .unwrap();
    assert_eq!(
        members(&r, "core-router-fb")
            .iter()
            .filter(|m| m.0 == "core-router-codex")
            .count(),
        1
    );
    assert!(
        r.yaml
            .contains("# out of quota until Monday\n        # - name: core-router-codex\n")
    );
}

#[test]
fn router_switch_restores_only_what_it_turned_off() {
    let off = run(
        HOME,
        vec![Op::SetRouter {
            router: "core-router-fb".into(),
            enabled: false,
        }],
    )
    .unwrap();
    assert!(!router(&off, "core-router-fb").enabled);
    assert!(warned(&off, "router-disabled", "core-router-fb"));
    assert_eq!(router(&off, "core-router").members.len(), 3);
    let on = run(
        &off.yaml,
        vec![Op::SetRouter {
            router: "core-router-fb".into(),
            enabled: true,
        }],
    )
    .unwrap();
    assert_eq!(on.yaml, HOME, "the member commented out before stays out");

    // A login router, written inline.
    let off = run(
        HOME,
        vec![Op::SetRouter {
            router: "core-router-gemini".into(),
            enabled: false,
        }],
    )
    .unwrap();
    assert!(
        off.yaml
            .contains("    antigravity: []\n      #~ - {name: gemini-3-pro"),
        "{}",
        off.yaml
    );
    let on = run(
        &off.yaml,
        vec![Op::SetRouter {
            router: "core-router-gemini".into(),
            enabled: true,
        }],
    )
    .unwrap();
    assert!(router(&on, "core-router-gemini").enabled);
    assert_eq!(
        members(&on, "core-router-gemini"),
        [("gemini-3-pro".into(), true, "ok")]
    );
    assert!(on.yaml.contains("      - {name: gemini-3-pro, alias: core-router-gemini, fork: true, force-mapping: true}"), "{}", on.yaml);
}

#[test]
fn rename_follows_references() {
    let r = run(
        HOME,
        vec![Op::RenameRouter {
            router: "core-router-claude".into(),
            to: "brain".into(),
            references: vec![0],
        }],
    )
    .unwrap();
    assert!(!r.yaml.contains("core-router-claude"), "{}", r.yaml);
    assert_eq!(comments(&r.yaml), comments(HOME));
    assert_eq!(
        members(&r, "core-router")[0],
        ("brain".into(), true, "router")
    );
    // The commented member follows its router's rename.
    let r = run(
        HOME,
        vec![Op::RenameRouter {
            router: "core-router-fb".into(),
            to: "spare".into(),
            references: vec![0],
        }],
    )
    .unwrap();
    assert!(
        r.yaml
            .contains("        # - name: core-router-codex\n        #   alias: spare\n"),
        "{}",
        r.yaml
    );
    assert!(
        run(
            HOME,
            vec![Op::RenameRouter {
                router: "core-router".into(),
                to: "core-router-fb".into(),
                references: vec![0]
            }]
        )
        .is_err()
    );
}

#[test]
fn delete_keeps_prose_and_drops_references_on_request() {
    let r = run(
        HOME,
        vec![Op::DeleteRouter {
            router: "core-router-claude".into(),
            drop_references: vec![0],
        }],
    )
    .unwrap();
    assert!(!r.yaml.contains("core-router-claude"), "{}", r.yaml);
    assert!(r.yaml.contains("    claude: []"), "{}", r.yaml);
    assert_eq!(comments(&r.yaml), comments(HOME));
    assert!(
        r.view
            .routers
            .iter()
            .all(|x| x.name != "core-router-claude"),
        "logins still list the old name"
    );
}

#[test]
fn creates_routers_in_logins_and_groups() {
    let r = run(
        HOME,
        vec![
            add(
                ListRef::Oauth {
                    channel: "claude".into(),
                },
                "cheap",
                "claude-sonnet-5",
            ),
            add(engine(), "mix", "cheap"),
            add(engine(), "mix", "grok-4.7"),
        ],
    )
    .unwrap();
    assert!(r.yaml.contains("      - name: claude-sonnet-5\n        alias: cheap\n        fork: true\n        force-mapping: true\n"), "{}", r.yaml);
    assert_eq!(
        members(&r, "mix"),
        [
            ("cheap".into(), true, "router"),
            ("grok-4.7".into(), true, "ok")
        ]
    );
    assert_eq!(comments(&r.yaml), comments(HOME));
    let two = run(
        HOME,
        vec![add(
            ListRef::Oauth {
                channel: "claude".into(),
            },
            "core-router-claude",
            "claude-sonnet-5",
        )],
    );
    assert!(two.unwrap_err().contains("one model per alias"));
}

#[test]
fn starts_from_an_empty_config() {
    for empty in [
        "",
        "config-version: 8\n",
        "# only a note\nconfig-version: 8\nserver:\n  port: 8317\n# bye\n",
    ] {
        let r = run(empty, vec![]).unwrap();
        assert!(r.view.routers.is_empty() && r.view.groups.is_empty());
        let r = run(
            empty,
            vec![
                Op::CreateGroup {
                    name: "routers".into(),
                    base_url: "http://127.0.0.1:8317/v1".into(),
                    priority: None,
                },
                add(engine(), "smart", "claude-opus-5"),
                add(engine(), "smart", "gpt-5.5"),
                add(
                    ListRef::Oauth {
                        channel: "codex".into(),
                    },
                    "fast",
                    "gpt-5.5",
                ),
            ],
        )
        .unwrap();
        assert_eq!(members(&r, "smart").len(), 2, "{}", r.yaml);
        assert_eq!(members(&r, "fast").len(), 1, "{}", r.yaml);
        kept(empty, &r.yaml, &[]);
    }
    let with_key = "access:\n  api-keys:\n    - dummy-client-key\n";
    let r = run(
        with_key,
        vec![Op::CreateGroup {
            name: "r".into(),
            base_url: "http://127.0.0.1:8317/v1".into(),
            priority: Some(-1),
        }],
    )
    .unwrap();
    assert!(r.yaml.contains("    - name: r\n      base-url: http://127.0.0.1:8317/v1\n      priority: -1\n      keys:\n        - api-key: dummy-client-key\n      models: []\n"), "{}", r.yaml);
    assert!(
        r.diff.iter().all(|l| !l.text.contains("dummy-client-key")),
        "{:?}",
        r.diff
    );
}

#[test]
fn cycles_nesting_and_inline_lists() {
    let go = |ops| {
        preview(&Request {
            yaml: WEIRD.into(),
            inventory: Inventory::default(),
            origin: Origin::default(),
            ops,
            disk: None,
            host_version: String::new(),
            restore: None,
        })
    };
    let r = go(vec![]).unwrap();
    for n in ["a", "b", "c"] {
        assert!(router(&r, n).in_cycle && router(&r, n).usable == 0);
        assert!(warned(&r, "cycle", n) && warned(&r, "no-usable", n));
    }
    for n in ["top", "d1", "d2", "d3", "d4"] {
        assert!(!router(&r, n).in_cycle);
        assert_eq!(router(&r, n).usable, 1, "{n}");
    }
    assert!(warned(&r, "unavailable", "lonely"));
    assert_eq!(router(&r, "pair").usable, 2);
    assert_eq!(
        members(&r, "parked-router"),
        [("parked".into(), false, "disabled")]
    );

    let r = go(vec![add(ListRef::Compat { group: 1 }, "pair", "top")]).unwrap();
    assert!(r.yaml.contains("    models:\n      - {name: leaf, alias: pair}\n      - {name: other, alias: pair}\n      - {name: top, alias: pair}\n"), "{}", r.yaml);
    assert!(r.yaml.contains("# closes the loop"));
    let r = go(vec![member(
        ListRef::Compat { group: 2 },
        "parked-router",
        "parked",
        true,
    )])
    .unwrap();
    assert!(
        r.yaml
            .contains("    models:\n    - name: parked\n      alias: parked-router\n"),
        "{}",
        r.yaml
    );
}

#[test]
fn comments_at_column_zero_still_belong_to_their_list() {
    // The proxy's v0 upload unindents comment lines.
    let flat: String = HOME
        .lines()
        .map(|l| {
            if l.trim_start().starts_with('#') {
                format!("{}\n", l.trim_start())
            } else {
                format!("{l}\n")
            }
        })
        .collect();
    let r = run(&flat, vec![]).unwrap();
    assert_eq!(
        members(&r, "core-router")[2],
        ("core-router-codex".into(), false, "disabled")
    );
    let r = run(
        &flat,
        vec![member(engine(), "core-router", "core-router-codex", true)],
    )
    .unwrap();
    assert!(
        r.yaml
            .contains("\n        - name: core-router-codex\n          alias: core-router\n"),
        "{}",
        r.yaml
    );
}

#[test]
fn windows_line_endings_survive() {
    let crlf = HOME.replace('\n', "\r\n");
    let r = run(&crlf, vec![add(engine(), "core-router", "grok-4.7")]).unwrap();
    assert!(!r.yaml.replace("\r\n", "").contains('\n'));
    kept(HOME, &r.yaml.replace("\r\n", "\n"), &[]);
}

#[test]
fn groups_can_be_disabled_and_ranked() {
    let r = run(
        HOME,
        vec![
            Op::SetGroup {
                group: 1,
                disabled: Some(true),
                priority: None,
            },
            Op::SetGroup {
                group: 0,
                disabled: None,
                priority: Some(5),
            },
        ],
    )
    .unwrap();
    kept(HOME, &r.yaml, &[]);
    assert!(warned(&r, "provider-disabled", "core-router-fb"));
    assert_eq!(r.view.groups[0].priority, 5);
    let back = run(
        &r.yaml,
        vec![Op::SetGroup {
            group: 1,
            disabled: Some(false),
            priority: None,
        }],
    )
    .unwrap();
    assert!(back.yaml.contains("      disabled: false\n"));
}

#[test]
fn preview_output_never_carries_secrets() {
    let r = run(HOME, vec![add(engine(), "core-router", "grok-4.7")]).unwrap();
    let shown = json!({"view": r.view, "diff": r.diff}).to_string();
    for secret in [
        "dummy-management-key",
        "dummy-client-key",
        "dummy-upstream-key",
    ] {
        assert!(!shown.contains(secret), "{shown}");
    }
}

#[test]
fn hostile_names_are_quoted_or_refused() {
    assert!(run(HOME, vec![add(engine(), "x\ny", "grok-4.7")]).is_err());
    assert!(run(HOME, vec![add(engine(), " x", "grok-4.7")]).is_err());
    for name in ["a: b", "true", "1.5", "#x", "{y}", "- z", "o'q\"", "ñandú"] {
        let r = run(HOME, vec![add(engine(), name, "grok-4.7")]).unwrap();
        assert_eq!(
            members(&r, name),
            [("grok-4.7".into(), true, "ok")],
            "{name}"
        );
    }
}

#[test]
fn anchors_are_left_alone() {
    let yaml = "api-keys:\n  openai-compatibility:\n    - name: a\n      base-url: http://127.0.0.1:8317/v1\n      models: &m\n        - {name: x, alias: r}\n    - name: b\n      base-url: http://127.0.0.1:8317/v1\n      models: *m\n";
    assert!(
        run(yaml, vec![add(engine(), "r", "y")])
            .unwrap_err()
            .contains("anchors")
    );
    assert!(run(yaml, vec![add(ListRef::Compat { group: 1 }, "r", "y")]).is_err());
}

#[test]
fn trailing_comments_are_left_out_of_rust_host_uploads() {
    let request = |host: &str, ops| Request {
        yaml: HOME.into(),
        inventory: inventory(),
        origin: Origin::default(),
        ops,
        disk: Some(HOME.into()),
        host_version: host.into(),
        restore: None,
    };
    let r = preview(&request(
        "cliproxy-rs-0.4.8",
        vec![add(engine(), "core-router", "grok-4.7")],
    ))
    .unwrap();
    assert!(r.yaml.ends_with("# end of file\n"));
    assert_eq!(format!("{}# end of file\n", r.upload), r.yaml);
    let r = preview(&request("8.0.35", vec![])).unwrap();
    assert_eq!(r.upload, HOME);
}

#[test]
fn rename_leaves_unrelated_lists_and_provider_model_ids_alone() {
    let yaml = "api-keys:\n  openai-compatibility:\n    - name: hub\n      base-url: http://127.0.0.1:8317/v1\n      models:\n        - {name: grok-4.7, alias: fast}\n        - {name: fast, alias: top}\n    - name: far\n      base-url: https://far.example.invalid/v1\n      models: [{name: fast, alias: other}]\n    - name: idle\n      base-url: https://idle.example.invalid/v1\n      models: []\n";
    let r = run(
        yaml,
        vec![Op::RenameRouter {
            router: "fast".into(),
            to: "quick".into(),
            references: vec![0],
        }],
    )
    .unwrap();
    assert_eq!(
        r.yaml,
        yaml.replace("alias: fast}", "alias: quick}")
            .replace("{name: fast, alias: top}", "{name: quick, alias: top}")
    );
}

#[test]
fn a_noted_last_member_survives_unindented_comments() {
    let yaml = "api-keys:\n  openai-compatibility:\n    - name: hub\n      base-url: http://127.0.0.1:8317/v1\n      models:\n        - {name: x, alias: r}\n# parked for now\n# - name: y\n#   alias: r\nrouting:\n  strategy: fill-first\n";
    let r = run(yaml, vec![]).unwrap();
    assert_eq!(members(&r, "r").len(), 2);
    let r = run(yaml, vec![member(engine(), "r", "y", true)]).unwrap();
    assert!(
        r.yaml
            .contains("        - name: y\n          alias: r\nrouting:"),
        "{}",
        r.yaml
    );
}

#[test]
fn router_switch_restores_an_ignored_login_duplicate() {
    let yaml = "oauth:\n  model-alias:\n    claude:\n      - {name: one, alias: r}\n      - {name: two, alias: r}\n";
    let off = run(
        yaml,
        vec![Op::SetRouter {
            router: "r".into(),
            enabled: false,
        }],
    )
    .unwrap();
    let on = run(
        &off.yaml,
        vec![Op::SetRouter {
            router: "r".into(),
            enabled: true,
        }],
    )
    .unwrap();
    assert_eq!(on.yaml, yaml);
}

#[test]
fn one_model_served_by_two_providers_is_not_a_router() {
    let yaml = "api-keys:\n  openai-compatibility:\n    - name: a\n      base-url: https://a.example.invalid/v1\n      models: [{name: m}]\n    - name: b\n      base-url: https://b.example.invalid/v1\n      models: [{name: m, alias: m}]\n";
    let r = run(yaml, vec![]).unwrap();
    assert!(r.view.routers.is_empty(), "{:?}", r.view.routers);
}

/// Two routers behind `router-main`, one of them a login alias, plus a router above.
const NESTED: &str = "\
config-version: 8
server: {port: 8317}
oauth:
  model-alias:
    claude:
      - {name: claude-opus-5, alias: router-claude, fork: true}
api-keys:
  openai-compatibility:
    - name: hub
      base-url: http://127.0.0.1:8317/v1
      models:
        - {name: router-claude, alias: router-main}
        - {name: fake-gemini, alias: router-main}
        # - {name: router-main, alias: parked}
        - {name: router-main, alias: top}
    - name: google
      base-url: https://google.example.invalid/v1
      models: [{name: gemini-demo, alias: fake-gemini}]
";

#[test]
fn a_member_router_that_cannot_answer_is_not_reported_as_disabled() {
    let go = |yaml: &str| {
        preview(&Request {
            yaml: yaml.into(),
            // The only account behind `router-claude` is switched off.
            inventory: Inventory {
                files: vec![AuthFile {
                    provider: "claude".into(),
                    disabled: true,
                    priority: 0,
                    models: Vec::new(),
                }],
                catalogs: Default::default(),
            },
            origin: Origin::default(),
            ops: vec![],
            disk: None,
            host_version: String::new(),
            restore: None,
        })
        .unwrap()
    };
    let member = |r: &Response, router_name: &str, name: &str| {
        let found = router(r, router_name)
            .members
            .iter()
            .find(|m| m.name == name)
            .unwrap();
        serde_json::to_value(found).unwrap()
    };

    let r = go(NESTED);
    let m = member(&r, "router-main", "router-claude");
    assert_eq!(m["enabled"], true);
    assert_eq!(m["status"], "cannot-answer", "{m}");
    assert_eq!(m["reason"], "provider-off");
    assert_eq!(m["router"], true);
    assert!(warned(&r, "cannot-answer", "router-main"));
    assert!(!warned(&r, "disabled", "router-main"));
    assert_eq!(router(&r, "router-main").usable, 1);
    assert_eq!(member(&r, "top", "router-main")["status"], "router");
    // Switched off by the user stays "disabled", whatever the target can do.
    assert_eq!(member(&r, "parked", "router-main")["status"], "disabled");

    // With the other member's provider off too, nothing above can answer either.
    let off = NESTED.replace(
        "    - name: google\n",
        "    - name: google\n      disabled: true\n",
    );
    let r = go(&off);
    assert_eq!(router(&r, "router-main").usable, 0);
    let m = member(&r, "top", "router-main");
    assert_eq!(m["status"], "cannot-answer", "{m}");
    assert_eq!(m["reason"], "provider-off");

    // A router the user switched off says so through its parents.
    let gone = NESTED.replace(
        "      - {name: claude-opus-5, alias: router-claude, fork: true}\n",
        "      []\n      #~ - {name: claude-opus-5, alias: router-claude, fork: true}\n",
    );
    let m = member(&go(&gone), "router-main", "router-claude");
    assert_eq!(m["status"], "cannot-answer", "{m}");
    assert_eq!(m["reason"], "router-off");
}

#[test]
fn switched_off_members_still_say_who_serves_them() {
    let yaml = NESTED.replace(
        "        - {name: fake-gemini, alias: router-main}\n",
        "        # - {name: fake-gemini, alias: router-main}\n",
    );
    let r = run(&yaml, vec![]).unwrap();
    let m = router(&r, "router-main")
        .members
        .iter()
        .find(|m| m.name == "fake-gemini")
        .unwrap();
    assert_eq!(m.status, "disabled");
    assert_eq!(m.sources, ["google"]);
}

#[test]
fn a_shared_dead_router_gives_one_reason_through_every_path() {
    let yaml = "\
api-keys:
  openai-compatibility:
    - name: hub
      base-url: http://127.0.0.1:8317/v1
      models:
        - {name: left, alias: top}
        - {name: right, alias: top}
        - {name: shared, alias: left}
        - {name: shared, alias: right}
        - {name: gone, alias: shared}
        - {name: loop-a, alias: loop-b}
        - {name: loop-b, alias: loop-a}
        - {name: loop-a, alias: beside}
        - {name: up, alias: beside}
    - name: far
      disabled: true
      base-url: https://far.example.invalid/v1
      models: [{name: x, alias: gone}]
    - name: near
      base-url: https://near.example.invalid/v1
      models: [{name: y, alias: up}]
";
    let r = run(yaml, vec![]).unwrap();
    for name in ["shared", "left", "right", "top"] {
        assert_eq!(router(&r, name).reason, "provider-off", "{name}");
    }
    // A router outside a loop is told about the member that only loops.
    assert!(warned(&r, "cannot-answer", "beside"));
    assert!(!warned(&r, "cannot-answer", "loop-a"));
}

#[test]
fn a_switched_off_member_does_not_hide_a_shadowed_router_name() {
    // A provider key also serves a model called `mix`, and the one the switched-off
    // member names.
    let yaml = "\
api-keys:
  claude:
    - models: [{name: mix}, {name: two}]
  openai-compatibility:
    - name: hub
      base-url: http://127.0.0.1:8317/v1
      models:
        - {name: one, alias: mix}
        # - {name: two, alias: mix}
    - name: far
      base-url: https://far.example.invalid/v1
      models: [{name: x, alias: one}]
";
    assert!(warned(&run(yaml, vec![]).unwrap(), "shadows-model", "mix"));
}

/// One login-alias router listed by two top routers: the shape the user reported.
const ALIAS: &str = "config-version: 8
oauth:
  model-alias:
    codex:
      # the only one
      - name: gpt-5.5
        alias: core-router-codex
        fork: true
        force-mapping: true
api-keys:
  openai-compatibility:
    - name: engine
      base-url: http://127.0.0.1:8317/v1
      models:
        - name: core-router-codex
          alias: core-router
        - name: claude-sonnet-5
          alias: core-router
        - name: core-router-codex
          alias: core-router-fb
";
const EMPTIED: &str = "# router-studio empty router: core-router-codex";

fn codex() -> ListRef {
    ListRef::Oauth {
        channel: "codex".into(),
    }
}

fn remove(list: ListRef, router: &str, model: &str) -> Op {
    Op::RemoveMember {
        list,
        router: router.into(),
        model: model.into(),
    }
}

fn replace(list: ListRef, router: &str, model: &str, to_list: ListRef, to: &str) -> Op {
    Op::ReplaceMember {
        list,
        router: router.into(),
        model: model.into(),
        to_list,
        to: to.into(),
    }
}

#[test]
fn removing_the_last_member_leaves_an_empty_router() {
    let out = run(ALIAS, vec![remove(codex(), "core-router-codex", "gpt-5.5")]).unwrap();
    assert!(out.yaml.contains("    codex: []\n      # the only one\n      # router-studio empty router: core-router-codex\n"), "{}", out.yaml);
    assert!(
        out.diff
            .iter()
            .any(|l| l.tag == '+' && l.text.trim() == EMPTIED),
        "{:?}",
        out.diff
    );
    // Still there after saving and reading the file again.
    // By then the login no longer lists the alias.
    let mut reloaded = inventory();
    reloaded.files[1]
        .models
        .retain(|m| m != "core-router-codex");
    let again = preview(&Request {
        inventory: reloaded,
        ..request(&out.yaml, vec![])
    })
    .unwrap();
    for view in [&out, &again] {
        let empty = router(view, "core-router-codex");
        assert!(empty.members.is_empty() && empty.enabled && empty.usable == 0);
        assert_eq!(
            (empty.reason, empty.home.as_ref()),
            ("empty", Some(&codex()))
        );
        let parent = &router(view, "core-router-fb").members[0];
        assert_eq!(
            (parent.router, parent.status, parent.reason),
            (true, "cannot-answer", "empty")
        );
        assert!(warned(view, "empty", "core-router-codex"));
        assert!(
            !warned(view, "no-usable", "core-router-codex")
                && !warned(view, "router-disabled", "core-router-codex")
        );
    }
    // The same model goes back, and the marker goes away.
    let back = run(
        &out.yaml,
        vec![add(codex(), "core-router-codex", "gpt-5.5")],
    )
    .unwrap();
    assert_eq!(back.yaml, ALIAS);
}

#[test]
fn an_empty_router_can_be_renamed_and_deleted() {
    let empty = run(ALIAS, vec![remove(codex(), "core-router-codex", "gpt-5.5")])
        .unwrap()
        .yaml;
    let renamed = run(
        &empty,
        vec![Op::RenameRouter {
            router: "core-router-codex".into(),
            to: "brain".into(),
            references: vec![0],
        }],
    )
    .unwrap();
    assert!(
        renamed
            .yaml
            .contains("# router-studio empty router: brain\n"),
        "{}",
        renamed.yaml
    );
    assert!(
        renamed
            .yaml
            .contains("- name: brain\n          alias: core-router-fb\n")
    );
    assert!(router(&renamed, "brain").members.is_empty());
    let deleted = run(
        &empty,
        vec![Op::DeleteRouter {
            router: "core-router-codex".into(),
            drop_references: vec![0],
        }],
    )
    .unwrap();
    assert!(
        !deleted.yaml.contains("core-router-codex\n"),
        "{}",
        deleted.yaml
    );
    // The parent that listed nothing else is now the empty one.
    assert!(router(&deleted, "core-router-fb").members.is_empty());
    assert!(
        deleted
            .yaml
            .contains("# router-studio empty router: core-router-fb\n")
    );
}

#[test]
fn a_model_is_replaced_in_one_change_and_stays_as_switched() {
    let same = run(
        ALIAS,
        vec![replace(
            codex(),
            "core-router-codex",
            "gpt-5.5",
            codex(),
            "gpt-6",
        )],
    )
    .unwrap();
    assert_eq!(
        same.yaml,
        ALIAS.replace("- name: gpt-5.5\n", "- name: gpt-6\n")
    );
    let off = run(
        ALIAS,
        vec![member(codex(), "core-router-codex", "gpt-5.5", false)],
    )
    .unwrap()
    .yaml;
    let still_off = run(
        &off,
        vec![replace(
            codex(),
            "core-router-codex",
            "gpt-5.5",
            codex(),
            "gpt-6",
        )],
    )
    .unwrap();
    assert_eq!(
        still_off.yaml,
        off.replace("name: gpt-5.5\n", "name: gpt-6\n")
    );
    let moved = run(
        &off,
        vec![replace(
            codex(),
            "core-router-codex",
            "gpt-5.5",
            engine(),
            "claude-sonnet-5",
        )],
    )
    .unwrap();
    assert_eq!(
        members(&moved, "core-router-codex"),
        [("claude-sonnet-5".to_string(), false, "disabled")]
    );
    assert!(
        !moved.yaml.contains("gpt-5.5") && !moved.yaml.contains(EMPTIED),
        "{}",
        moved.yaml
    );
    assert!(
        moved.yaml.contains("      # the only one\n"),
        "{}",
        moved.yaml
    );
    let across = run(
        ALIAS,
        vec![replace(
            codex(),
            "core-router-codex",
            "gpt-5.5",
            engine(),
            "claude-sonnet-5",
        )],
    )
    .unwrap();
    assert_eq!(
        members(&across, "core-router-codex"),
        [("claude-sonnet-5".to_string(), true, "ok")]
    );
    let taken = run(
        ALIAS,
        vec![replace(
            engine(),
            "core-router",
            "claude-sonnet-5",
            engine(),
            "core-router-codex",
        )],
    );
    assert!(taken.unwrap_err().contains("already a member"));
}

#[test]
fn a_leftover_marker_never_hides_a_real_model() {
    let marked = ALIAS.replace("      models:\n", "      models:\n        # router-studio empty router: claude-sonnet-5\n        # router-studio empty router: core-router\n");
    let out = run(&marked, vec![]).unwrap();
    let names: Vec<&str> = out.view.routers.iter().map(|r| r.name.as_str()).collect();
    assert!(!names.contains(&"claude-sonnet-5"), "{names:?}");
    assert_eq!(router(&out, "core-router").members.len(), 2);
}

/// The Go host rewrites the file on save and pulls the comment out to its list's key.
#[test]
fn an_empty_router_keeps_its_list_after_the_go_host_moves_the_comment() {
    let oauth = ALIAS.replace(
        "    codex:\n      # the only one\n      - name: gpt-5.5\n        alias: core-router-codex\n        fork: true\n        force-mapping: true\n",
        "    codex: []\n    # router-studio empty router: core-router-codex\n",
    );
    let group = ALIAS.replace(
        "      models:\n        - name: core-router-codex\n          alias: core-router\n        - name: claude-sonnet-5\n          alias: core-router\n        - name: core-router-codex\n          alias: core-router-fb\n",
        "      models: []\n      # router-studio empty router: spare\n    - name: other\n      base-url: https://other.example.invalid/v1\n",
    );
    let mut reloaded = inventory();
    reloaded.files[1]
        .models
        .retain(|m| m != "core-router-codex");
    let read = |yaml: &str, ops| {
        preview(&Request {
            inventory: reloaded.clone(),
            ..request(yaml, ops)
        })
        .unwrap()
    };
    for (yaml, name, home) in [
        (oauth, "core-router-codex", codex()),
        (group, "spare", engine()),
    ] {
        let out = read(&yaml, vec![]);
        assert_eq!(router(&out, name).home.as_ref(), Some(&home), "{yaml}");
        let filled = read(&yaml, vec![add(home.clone(), name, "gpt-6")]);
        assert_eq!(members(&filled, name)[0].0, "gpt-6");
        assert!(!filled.yaml.contains("empty router"), "{}", filled.yaml);
    }
}

/// The Go host deletes a login channel with nothing switched on, comments and all,
/// the next time it saves its own config.
#[test]
fn go_hosts_are_warned_about_what_they_would_delete() {
    let lost = |host: &str, ops: Vec<Op>| -> Vec<(String, String)> {
        let out = preview(&Request {
            host_version: host.into(),
            ..request(ALIAS, ops)
        })
        .unwrap();
        let found = out.view.warnings.iter().filter(|w| w.code == "go-drops");
        found
            .map(|w| (w.router.clone(), w.member.clone()))
            .collect()
    };
    let off = || vec![member(codex(), "core-router-codex", "gpt-5.5", false)];
    let emptied = || vec![remove(codex(), "core-router-codex", "gpt-5.5")];
    let want = vec![("core-router-codex".to_string(), "codex".to_string())];
    assert_eq!(lost("8.1.40", off()), want);
    assert_eq!(lost("8.1.40", emptied()), want);
    assert!(lost("cliproxy-rs-0.4.8", off()).is_empty());
    assert!(lost("", off()).is_empty());
    // Anything else switched on in the channel keeps it.
    let mut beside = vec![add(codex(), "other", "gpt-6")];
    beside.extend(off());
    assert!(lost("8.1.40", beside).is_empty());
    assert!(lost("8.1.40", vec![]).is_empty());
}

const PLUGINS: &str = "# top\nplugins:\n  enabled: true # keep\n  dir: /p\n  configs:\n    other:\n      enabled: true\n    router-studio:\n      # why it is here\n      enabled: true\n      priority: 1\n    # after\n    last:\n      enabled: false\nrouting:\n  strategy: round-robin\n# end\n";

fn traffic(enabled: bool) -> Op {
    Op::SetTraffic { enabled }
}

#[test]
fn live_traffic_switch_touches_only_its_line() {
    let on = run(PLUGINS, vec![traffic(true)]).unwrap();
    let want = PLUGINS.replace(
        "      priority: 1\n",
        "      priority: 1\n      traffic: true\n",
    );
    assert_eq!(on.yaml, want);
    let shown: Vec<_> = on
        .diff
        .iter()
        .filter(|l| l.tag != ' ')
        .map(|l| (l.tag, l.text.as_str()))
        .collect();
    assert_eq!(shown, [('+', "      traffic: true")]);

    let off = run(&want, vec![traffic(false)]).unwrap();
    assert_eq!(off.yaml, want.replace("traffic: true", "traffic: false"));
    let noted = want.replace("traffic: true", "traffic: true # mine");
    assert_eq!(
        run(&noted, vec![traffic(false)]).unwrap().yaml,
        noted.replace("traffic: true", "traffic: false")
    );
    // Nothing to write when it already is as asked.
    assert!(!run(&want, vec![traffic(true)]).unwrap().changed);
    assert!(!run(PLUGINS, vec![traffic(false)]).unwrap().changed);
}

#[test]
fn live_traffic_switch_creates_what_is_missing() {
    let entry = "    router-studio:\n      enabled: true\n      traffic: true\n";
    for (before, after) in [
        (
            "plugins:\n  configs: {} # none yet\n",
            format!("plugins:\n  configs: # none yet\n{entry}"),
        ),
        (
            "a: 1\n# end\n",
            format!("a: 1\nplugins:\n  configs:\n{entry}# end\n"),
        ),
        (
            "plugins:\n  enabled: true # on\n",
            format!("plugins:\n  enabled: true # on\n  configs:\n{entry}"),
        ),
        (
            "plugins:\n  configs: {}\n",
            format!("plugins:\n  configs:\n{entry}"),
        ),
        (
            "plugins:\n  configs:\n    router-studio:\n    b:\n      x: 1\n",
            "plugins:\n  configs:\n    router-studio:\n      traffic: true\n    b:\n      x: 1\n"
                .into(),
        ),
        (
            "plugins:\n  configs:\n    router-studio: {} # mine\n",
            "plugins:\n  configs:\n    router-studio: # mine\n      traffic: true\n".into(),
        ),
    ] {
        assert_eq!(
            run(before, vec![traffic(true)]).unwrap().yaml,
            after,
            "{before}"
        );
    }
    let crlf = PLUGINS.replace('\n', "\r\n");
    assert_eq!(
        run(&crlf, vec![traffic(true)]).unwrap().yaml,
        crlf.replace("priority: 1\r\n", "priority: 1\r\n      traffic: true\r\n")
    );
}

#[test]
fn live_traffic_switch_leaves_inline_sections_alone() {
    for yaml in [
        "plugins:\n  configs:\n    router-studio: {enabled: true}\n",
        "plugins: {enabled: true}\n",
        "x: &c\n  enabled: true\nplugins:\n  configs:\n    router-studio: *c\n",
        "plugins:\n  configs:\n    router-studio:\n      traffic: >\n        true\n",
    ] {
        assert!(run(yaml, vec![traffic(true)]).is_err(), "{yaml}");
    }
}

#[test]
fn the_page_is_told_what_the_config_says_about_traffic() {
    let on = |yaml: &str, ops| run(yaml, ops).unwrap().view.settings.traffic;
    assert!(!on(PLUGINS, vec![]));
    assert!(on(PLUGINS, vec![traffic(true)]));
    assert!(on(
        "plugins:\n  configs:\n    router-studio:\n      traffic: true\n",
        vec![]
    ));
    assert!(!on(
        "plugins:\n  configs:\n    other:\n      traffic: true\n",
        vec![]
    ));
}

#[test]
fn live_traffic_switch_fills_an_empty_value() {
    let config = |line: &str| {
        format!("plugins:\n  configs:\n    router-studio:\n{line}      priority: 1\n# end\n")
    };
    for (before, after) in [
        ("      traffic:\n", "      traffic: true\n"),
        ("      traffic: # later\n", "      traffic: true # later\n"),
        ("      traffic: ~\n", "      traffic: true\n"),
        ("      traffic: \"false\"\n", "      traffic: true\n"),
        ("      traffic: yes\n", "      traffic: true\n"),
    ] {
        assert_eq!(
            run(&config(before), vec![traffic(true)]).unwrap().yaml,
            config(after),
            "{before}"
        );
    }
    let last = "plugins:\n  configs:\n    router-studio:\n      traffic:\n";
    assert_eq!(
        run(last, vec![traffic(true)]).unwrap().yaml,
        last.replace("traffic:", "traffic: true")
    );
}
