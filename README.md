# Router Studio

A visual router editor that lives inside CLIProxy. It shows your routers as a tree, warns about members that cannot work, and lets you edit them with a reviewable diff.

It does **not** route anything. It declares only the plugin management capability, never sees a model request, and writes only your proxy's own config through the Management API. Remove it and every router keeps working.

- Create, rename, delete, enable and disable routers; add and remove members.
- Staged changes, diff with secrets hidden, refusal if the config changed meanwhile, undo of the last apply.
- Comments and unrelated settings are preserved (see the note on the Go host below).
- English and Spanish, light and dark, usable on a phone. No external requests.

Read [docs/LIMITATIONS.md](docs/LIMITATIONS.md) for what native routing can and cannot do.

## Compatibility

Plugin ABI v1, plugin id `router-studio`. Tested on Linux x86-64 with cliproxy-rs 0.4.8 and CLIProxyAPI (Go) 8.0.35. Other platforms are untested.

## Build

Needs a recent stable Rust (1.88 or newer). The page is plain HTML, CSS and JavaScript embedded in the library, with no build step.

```sh
cargo build --release
```

## Install

1. Create the plugins folder and copy the library under the plugin's name:

   ```sh
   mkdir -p /path/to/plugins
   cp target/release/librouter_studio.so /path/to/plugins/router-studio.so
   ```

2. Add to your proxy config (a management key must already be set):

   ```yaml
   plugins:
     enabled: true
     dir: /path/to/plugins
     configs:
       router-studio:
         enabled: true
   ```

3. Restart the proxy, then open `http://<proxy>/v0/resource/plugins/router-studio/ui` and enter your management key. `GET /v0/management/plugins` should list the plugin as registered.

The page itself is public and contains no data; everything it reads needs the management key. Use HTTPS or a private network if you open it remotely. The key stays in memory unless you ask to keep it in the tab (`sessionStorage`).

## Uninstall

Delete `router-studio.so`, remove `plugins.configs.router-studio` from the config, and restart. Routers are ordinary config entries and stay. Members you disabled stay as comments.

## Try it with fake data

Needs Node 22 or newer and a `cliproxy` binary. Everything is local: fake providers, a fake login and dummy keys.

```sh
cargo build --release
CLIPROXY_BIN=/path/to/cliproxy RS_PORT=18480 node e2e/demo.mjs
```

It prints the address and key, uses `RS_PORT` and `RS_PORT + 1`, keeps its files in `target/demo` (or `RS_DEMO_DIR`) and stops with Ctrl-C.

## Develop

```sh
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
cargo build --release
node e2e/run.mjs        # real page in headless Chrome against a throwaway proxy
node e2e/fixtures.mjs   # comment preservation through the host's management API
node e2e/stress.mjs     # random edits, each compared with its preview
```

The scripts read `CLIPROXY_BIN`, `CHROME_BIN`, `RS_PORT`, `RS_DEMO_DIR` and `RS_SHOTS`.

| Path | Contents |
| --- | --- |
| `src/plugin.rs` | C ABI and the plugin's one page and one route |
| `src/yaml.rs`, `src/config.rs`, `src/edit.rs` | Comment-preserving line edits |
| `src/model.rs` | Router tree and warnings |
| `src/diff.rs` | Diff with secrets hidden |
| `ui/` | The page |
