//! A backup order and the live-traffic switch in one reviewed change.

use router_studio::api::{Request, preview};
use router_studio::config::ListRef;
use router_studio::edit::Op;
use router_studio::fallback::Pick;
use router_studio::model::{AuthFile, Inventory, Origin};
use std::collections::BTreeMap;

const CONFIG: &str = "config-version: 8
access:
  api-keys:
    - secret-client-key
plugins:
  enabled: true # keep
  configs:
    router-studio:
      # why it is here
      enabled: true
api-keys:
  openai-compatibility:
    - name: hub
      base-url: http://127.0.0.1:8317/v1
      keys:
        - api-key: secret-client-key
      models:
        # daily
        - name: a
          alias: r # first
        - name: b # second
          alias: r
# end of file
";

#[test]
fn a_backup_order_and_the_traffic_switch_apply_together() {
    let pick = |model: &str| Pick {
        list: Some(ListRef::Compat { group: 0 }),
        model: model.into(),
    };
    let request = Request {
        yaml: CONFIG.into(),
        // A login with its own priority, as the account list reports it.
        inventory: Inventory {
            files: vec![AuthFile {
                provider: "claude".into(),
                priority: 5,
                ..AuthFile::default()
            }],
            ..Inventory::default()
        },
        origin: Origin {
            host: "127.0.0.1".into(),
            port: "8317".into(),
        },
        ops: vec![
            Op::SetTraffic { enabled: true },
            Op::SetLevels {
                router: "r".into(),
                levels: vec![vec![pick("b")], vec![pick("a")]],
                groups: vec![0],
                logins: BTreeMap::new(),
                base_url: "http://127.0.0.1:8317/v1".into(),
            },
        ],
        disk: None,
        host_version: String::new(),
        restore: None,
    };
    let out = preview(&request).unwrap();

    assert!(out.view.settings.traffic);
    let mut order: Vec<_> = out.view.routers[0]
        .members
        .iter()
        .map(|m| (m.priority, m.name.as_str()))
        .collect();
    order.sort_unstable_by(|x, y| y.cmp(x));
    assert_eq!(order, [(0, "b"), (-1, "a")]);
    for comment in CONFIG.lines().filter_map(|l| l.find('#').map(|i| &l[i..])) {
        assert!(out.yaml.contains(comment), "lost {comment:?}\n{}", out.yaml);
    }
    assert!(out.diff.iter().all(|l| !l.text.contains("secret-")));
}
