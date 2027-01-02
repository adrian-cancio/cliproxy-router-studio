# Router Studio

Management CLIProxy plugin: a visual router editor with backup order, live account status, a Test button and opt-in live traffic counters. Read `README.md` for the layout.

- Declare only `management_api`, plus `usage_plugin` while `traffic: true`. Nothing in a request's path: the plugin must never change a model request or make its answer wait.
- The only model request is the Test button's: sent by the page, on a click, never in the background.
- Traffic keeps counters only, in memory, bounded. Read no key, account or error-text field from a usage record.
  The only ids read are the trace ids that join the levels of one request; keep them hashed and for minutes.
  A lane shows only what is known to have started there: never guess, count it as unattributed.
- Config changes go through the native Management API; never write the file directly.
  A routing group can remember a failure by router name: a change that puts a model in one is saved
  twice (`src/cooling.rs`), and the second save must leave no trace.
- Edits replace only their own lines. Every new operation needs a comment-preservation test.
- Never show, log or persist keys; new diff output must stay covered by `secrets_never_show`.
- Show in the UI only what native routing does; document gaps in `docs/LIMITATIONS.md`.
- Both views stage the same operations; a change to one needs the other checked (`e2e/run.mjs` drives the list, `e2e/graph.mjs` the graph).
- A change to the drawing must keep `e2e/layout.mjs` passing: no shared endpoints, no overlapping lines, no text outside its card.
- The features share the graph, the top bar and the panels: `e2e/combined.mjs` (part of `run.mjs`) checks them all on at once, desktop and 390px.
- The page's scripts share one global scope: a top-level name used twice stops a whole script.
- Checks: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test`, then `node e2e/{run,fixtures,stress,traffic}.mjs`.
- Test only against throwaway proxies with fake data, never a real instance.
- The Go CLIProxyAPI rewrites the file on save: check config-format changes against it too (`CLIPROXY_BIN`).
- A release is `scripts/release.sh`; the version comes from `Cargo.toml`. The plugin store rejects one without all six platforms: keep the script and the `platforms.yml` matrix in step.
- README screenshots use fake data only.
