# Router Studio

**See and edit your [CLIProxy](https://github.com/router-for-me/CLIProxyAPI) routers as a graph.** Router Studio is a plugin that lives inside your proxy. It shows which routers call which models, through which login or provider, and lets you change that with a reviewable diff.

![The graph view, Combined layout: three top routers share three single-model routers, each served by a login; the router called everything also calls a model from a local provider](docs/images/graph.png)

<sub>`B1` marks a backup; `‖` a member that is switched off.</sub>

It is an editor, not a router, and writes only your proxy's own config through the Management API. Out of the box it declares only the plugin management capability and never sees a model request; the one model request the page itself sends is the **Test** button's, when you click it. [Live traffic](#live-traffic), which you have to turn on, adds the usage capability: the proxy then hands the plugin a record *after* each request. It never changes one, and answers do not wait for it (see [what it costs](docs/LIMITATIONS.md#live-traffic)). Remove the plugin and every router keeps working.

- **At a glance:** what each router contains, who shares what, what is switched off (grey), what cannot answer (red) and why.
- **What is happening now:** which logins are ready, cooling down (and until when), in error or disabled, with 5-hour and weekly usage when the proxy has seen it.
- **Edit in place:** create, nest, rename, replace, switch off and delete, from the graph or from a list.
- **Try it:** a **Test** button on every router and member sends one short request and shows the time it took, or the HTTP status and what kind of failure it was.
- **Safe to try:** changes are staged, shown as a diff with secrets hidden, refused if the config changed meanwhile, and the last apply can be undone.
- **Your file stays yours:** comments and unrelated settings are preserved (see the notes on the [Go host](docs/LIMITATIONS.md#saving)).
- English and Spanish, light and dark, usable on a phone, no external requests.

## Install

You need a CLIProxy with a management key set and plugins enabled.

### From the plugin store

Router Studio is in the [official store](https://github.com/router-for-me/CLIProxyAPI-Plugins-Store): install it from your management panel's plugin store, or with:

```sh
curl -X POST -H "Authorization: Bearer $KEY" \
  http://<proxy>/v0/management/plugin-store/router-studio/install
```

### By hand

1. From the latest release, download `checksums.txt` and the archive for your proxy's system, check it, and unzip the library into your plugins folder. Releases carry `router-studio_<version>_<os>_<arch>.zip` for `linux`, `darwin` (macOS) and `windows`, each as `amd64` and `arm64`.

   ```sh
   sha256sum -c --ignore-missing checksums.txt
   unzip router-studio_*_linux_amd64.zip 'router-studio.*' -d /path/to/plugins
   ```

2. Add this to your config and restart the proxy:

   ```yaml
   plugins:
     enabled: true
     dir: /path/to/plugins
     configs:
       router-studio:
         enabled: true
   ```

Then open `http://<proxy>/v0/resource/plugins/router-studio/ui` and enter your management key. The page itself is public and holds no data; everything it reads needs the key. Use HTTPS or a private network if you open it remotely. The key stays in memory unless you ask to keep it in the tab.

## Start from an empty config

Log in to your providers as you normally would, and keep at least one client API key in the config.

1. **+ New router.** Give it a name, such as `team-claude`, and pick a model. A router over one login model is a *login alias*: your clients ask for `team-claude`, and you change the model behind it in one place.
2. **Make one per provider** the same way.
3. **Combine them.** Create another router and pick a router as its first member. A router that holds routers lives in a *routing group*, a provider entry that calls your own proxy. If you have none, the dialog explains it and adds it with your change.
4. **Review and apply.** Nothing is written until you confirm the diff.

| Creating the first router | Reviewing a change |
| --- | --- |
| ![New router dialog: a name, a model and where it is stored](docs/images/first-router.png) | ![Review dialog: what saving does about remembered failures, and the diff of the config](docs/images/review.png) |

## What you can build

The screenshot at the top is this config. Every line of it is native CLIProxy; Router Studio only draws and edits it.

```yaml
oauth:
  model-alias:
    claude:
      - name: claude-sonnet-5
        alias: team-claude
        fork: true
        force-mapping: true
    codex:
      - name: gpt-6-luna
        alias: team-codex
        fork: true
        force-mapping: true
    xai:
      - name: grok-4.7
        alias: team-grok
        fork: true
        force-mapping: true

api-keys:
  openai-compatibility:
    - name: routers
      base-url: http://127.0.0.1:8317/v1 # your proxy itself
      keys:
        - api-key: YOUR_CLIENT_KEY # one of your client keys
      models:
        - name: team-claude
          alias: daily
        - name: team-codex
          alias: daily
        # - name: team-grok
        #   alias: daily
        - name: team-claude
          alias: everything
        - name: team-codex
          alias: everything
        - name: team-grok
          alias: everything
        - name: qwen3-coder
          alias: everything
        - name: team-claude
          alias: resilient
    - name: routers-backup
      priority: -1 # used only when "routers" cannot answer
      base-url: http://127.0.0.1:8317/v1
      keys:
        - api-key: YOUR_CLIENT_KEY
      models:
        - name: team-codex
          alias: resilient
    - name: local # whatever else offers a model
      base-url: http://127.0.0.1:11434/v1
      keys:
        - api-key: unused
      models:
        - name: qwen3-coder
          alias: qwen3-coder
```

| Router | What a request for it does |
| --- | --- |
| `team-claude`, `team-codex`, `team-grok` | Goes to that one login model. |
| `daily` | Takes turns between `team-claude` and `team-codex`. `team-grok` is switched off: kept, commented out, one click to bring back. |
| `everything` | Takes turns between the three and a model used directly. |
| `resilient` | Uses `team-claude`, and `team-codex` only when `team-claude` cannot answer. |

## Backup order

Say "use this first; if it cannot answer, that one" without knowing about groups or priorities. Open **Backup order** from a router's `⋯` menu, its side panel or the list: move members between *First choice*, *Backup 1*, *Backup 2*…, add a backup, or put everyone back to taking turns. The dialog says which provider groups it will create or change, and the change is staged and reviewed like any other.

The next level takes over on a rate limit, a server error, a refused account or a disabled one, not on a bad request. In a routing group the proxy can remember a failure by router name rather than by model, so when a change puts a model where another may have failed, Router Studio saves twice to make it forget; the review says so ([how, and its limits](docs/LIMITATIONS.md#forgetting-a-failure)). With session affinity on, a conversation that moved to a backup stays there while it remains active. Details and what was observed: [docs/LIMITATIONS.md](docs/LIMITATIONS.md#backup-order).

## Know the limits

Router Studio can only do what the proxy does.

- **Members of one level take turns.** There are no per-member weights.
- **The only ordered fallback** is between provider groups with different `priority`, as in `resilient`; **Backup order** writes it.
- **A login alias holds one model per login.** Use **Replace…** to change it.
- **Nested routers are real requests** from the proxy to itself, and the proxy does not stop loops. Router Studio warns before you create one.
- **On the Go CLIProxyAPI,** saving rewrites the whole file, and the proxy deletes a login channel in which everything is switched off the next time it saves its own config. Router Studio warns when that applies.

Details, with evidence: [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Live traffic

Off until you turn it on, with the **Traffic: off** button (a reviewed, one-line config change) or in the plugin's settings:

```yaml
plugins:
  configs:
    router-studio:
      enabled: true
      traffic: true
```

The graph then shows, on each connection, its share of the router's calls, the number of calls, the average time and the failures over the last 5, 15 or 60 minutes. Lines with more calls are thicker, lines without calls are hairlines, and failures are written out, not only coloured. The list view and the details panel show the same numbers.

In **By router** each lane counts only the calls that started at its router, although nested routers are shared; **Combined**, the list and the details add everyone. Calls sent straight to a nested router get a lane of their own, and calls that cannot be traced to where they started are counted as such above the graph, not copied onto the lanes.

![Live traffic on the graph](docs/images/traffic.png)

- **Kept:** provider, requested name and served model, counts, total duration, the last failure's HTTP status and the name each request started with.
- **Not kept:** prompts, answers, API keys, account names, emails, session ids, error text. The proxy's record does contain keys, account file names and error text; the plugin reads none of those fields. It does read the trace ids that join the levels of one request; they are held only as hashes, in memory, for a few minutes, and never shown.
- **Where:** in the plugin's memory only, one counter per connection and minute, for at most an hour. No disk, no network. **Clear counts** empties it, and so do turning it off and restarting the proxy.
- **Numbers, not tracing:** there is no view of a single request, and not every call can be traced to where it started. See [the limits](docs/LIMITATIONS.md#live-traffic).

## Using it

The `⋯` button on a router, in the side panel or on its card, has every action. A dialog's button stays off until nothing is missing, and it says what still is.

- **Layout:** *By router* (default) gives each top router its own lane, repeating what is shared. *Combined* draws each thing once.
- **Who connects what:** follow the colour, or the router's number where several lines meet. Hover to light a whole path.
- **State** is never only colour: `off` is grey and dashed, `✕` cannot answer, `!` provider off, long dashes `backup`, moving dashes `loop`.
- **Test:** on a router or a member (in the graph: in the details panel or `⋯`). A dialog says what will be called; nothing is sent until you press **Send test**, and it uses quota. It tests the saved config, signed with the first key in `access.api-keys`, and calls a *name*, so it cannot prove that one particular connection works ([why](docs/LIMITATIONS.md#testing)).
- **Right now:** under its configured state, a provider card says what the proxy reports about its accounts: `✓` ready, `◷` cooling down (with the time), `✕` error, `‖` disabled, `?` unknown. Details per account and model are in the side panel. It is read when the page loads, after a save, and with **Check again**; it is never polled, and the time it was read is written above the column. The list view shows the summary for each kind of login.
- **Add a member:** drag a model or router onto a router (on touch, by its handle), or use `+` or `⋯`.
- **Change or remove:** select a router, connection, model or provider; actions are in the details panel. Removing the last member leaves an empty router that accepts members again.
- **Move around:** drag, scroll to zoom, `Fit`. With the canvas focused, arrows pan, `+`/`-` zoom, `0` fits. `Ctrl+Z` takes back the last staged step.

![Live status of two Claude logins, one cooling down](docs/images/live-status.png)

## Compatibility

Plugin ABI v1, plugin id `router-studio`. The browser and save tests of v0.4.1 were run on Linux x86-64 with cliproxy-rs 0.4.8; the run with CLIProxyAPI (Go) 8.1.41 was for v0.4.0. The other builds are only loaded.

| Build | Checked |
| --- | --- |
| Linux x86-64 (glibc) | Full browser and save tests on cliproxy-rs 0.4.8 (v0.4.1) and CLIProxyAPI (Go) 8.1.41 (v0.4.0). |
| Windows x86-64 | Loads and answers over the plugin ABI on Windows (CI). v0.3.3 also ran inside the official 8.1.40 Windows binary under Wine. |
| Windows arm64 | Loads and answers over the plugin ABI on Windows arm64 (CI); **not tried inside a proxy**. |
| Linux arm64 (glibc) | Loads and answers over the plugin ABI on arm64 (CI); **not tried inside a proxy**. |
| macOS x86-64, arm64 | Loads and answers over the plugin ABI on macOS (CI); **not tried inside a proxy**. |

The musl and `no-plugin` builds of the proxy cannot load plugins. Only headless Chrome has been used to test the page.

## Upgrade and uninstall

Installing a newer version from the store over a loaded one needed no restart on Linux, on either proxy. By hand, on cliproxy-rs, copy the new library next to the old one as `router-studio-v<version>.so`, then switch the plugin off and on:

```sh
for on in false true; do
  curl -X PATCH -H "Authorization: Bearer $KEY" -d "{\"enabled\":$on}" \
    http://<proxy>/v0/management/plugins/router-studio/config
done
```

Do not overwrite a loaded file. Otherwise, restart the proxy.

To uninstall, delete the `router-studio*` libraries from the plugins folder (the store uses `plugins/<os>/<arch>/`), remove `plugins.configs.router-studio`, and restart. Your routers stay: they are ordinary config entries, and members you switched off stay as comments.

## Build and develop

Needs Rust 1.88 or newer. The page is plain HTML, CSS and JavaScript embedded in the library, with no build step.

```sh
cargo build --release          # target/release/librouter_studio.so
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
node e2e/run.mjs               # browser checks, combined.mjs and cooling.mjs included (Node 22+, Chrome; several minutes)
node e2e/fixtures.mjs          # comments survive saving through the proxy
node e2e/stress.mjs            # random edits, each compared with its preview
node e2e/traffic.mjs           # live traffic: counts, drawing, privacy and delay, chains.mjs included
```

To try it with fake providers, logins and keys, nothing leaving your machine:

```sh
CLIPROXY_BIN=/path/to/cliproxy RS_PORT=18480 node e2e/demo.mjs
```

The scripts read `CLIPROXY_BIN`, `CHROME_BIN`, `RS_PORT`, `RS_DEMO_DIR` and `RS_SHOTS`.

`scripts/release.sh` cross-builds every platform into `dist/` with its `checksums.txt`; it needs [cargo-zigbuild](https://github.com/rust-cross/cargo-zigbuild) and zig (`pip install cargo-zigbuild ziglang`). The `platforms` workflow, run by hand, builds them and loads each on its own operating system and architecture.

| Path | Contents |
| --- | --- |
| `src/plugin.rs` | C ABI, the plugin's one page and two routes |
| `src/traffic.rs` | Live traffic counters, in memory |
| `src/chains.rs` | Which router each call of a nested request started at |
| `src/yaml.rs`, `src/config.rs`, `src/edit.rs` | Comment-preserving line edits |
| `src/model.rs`, `src/diff.rs` | Router tree and warnings; diff with secrets hidden |
| `src/fallback.rs` | Backup levels as provider group priorities |
| `src/cooling.rs` | Which remembered failures a change must make the proxy drop |
| `ui/probe.js` | The Test button |
| `ui/live.js` | What the proxy reports about each account now |
| `ui/fallback.js` | The backup order editor |
| `ui/traffic.js` | Live traffic numbers on the connections |
| `ui/` | The page: `graph.js`, `layout.js`, `manage.js`, `app.js` |

## License

[MIT](LICENSE) © Adrián Cancio. Release archives include the licenses of the Rust crates used.
