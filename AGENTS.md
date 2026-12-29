# Router Studio

Management-only CLIProxy plugin: a visual router editor. Read `README.md` for the layout.

- Declare only `management_api`. The plugin must never touch a model request.
- Config changes go through the native Management API; never write the file directly.
- Edits replace only their own lines. Every new operation needs a comment-preservation test.
- Never show, log or persist keys; new diff output must stay covered by `secrets_never_show`.
- Show in the UI only what native routing does; document gaps in `docs/LIMITATIONS.md`.
- Both views stage the same operations; a change to one needs the other checked (`e2e/run.mjs` drives the list, `e2e/graph.mjs` the graph).
- A change to the drawing must keep `e2e/layout.mjs` passing: no shared endpoints, no overlapping lines, no text outside its card.
- Checks: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test`, then `node e2e/{run,fixtures,stress}.mjs`.
- Test only against throwaway proxies with fake data, never a real instance.
- The Go CLIProxyAPI rewrites the file on save: check config-format changes against it too (`CLIPROXY_BIN`).
- A release is `scripts/release.sh`; the version comes from `Cargo.toml`. The plugin store rejects one without all six platforms: keep the script and the `platforms.yml` matrix in step.
- README screenshots use fake data only.
