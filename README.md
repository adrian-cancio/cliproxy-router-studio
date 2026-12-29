# Router Studio

A visual router editor that lives inside CLIProxy. It draws your routers as a graph, warns about members that cannot work, and lets you edit them with a reviewable diff.

It does **not** route anything. It declares only the plugin management capability, never sees a model request, and writes only your proxy's own config through the Management API. Remove it and every router keeps working.

- Graph view (default): routers, nested routers, models and the login or provider that serves each model, with disabled, broken, loop and priority-tier states. A list view is in the second tab.
- Every router has a number and a colour, used on its card and on the connections that leave it. No two connections share a start or an end point.
- Create, rename, delete, enable and disable routers; add and remove members; create a router inside another in one step.
- Staged changes, diff with secrets hidden, refusal if the config changed meanwhile, undo of the last apply.
- Comments and unrelated settings are preserved (see the note on the Go host below).
- English and Spanish, light and dark, usable on a phone. No external requests.

## Managing routers

The panel on the left lists your routers, each with what is inside it. The `⋯` button on a row or on a card has every action:

| Action | What it does |
| --- | --- |
| Add member… | A model or a router, searched by name. |
| New nested router inside… | Name it, pick its first member; both changes are staged together. |
| Add an existing router inside… | Routers that would close a loop, or are already inside, cannot be chosen. |
| Put this router inside another… | The same from the other end; a loop needs a confirmation. |
| Rename, Disable, Delete, Remove from parent | As named. |

Models listed directly by a router have their own row under it, with Disable, Enable, Replace and Remove.

**Replace…** puts another model in a member's place as one change, switched on or off as it was. It is the way to change the model of a login alias, which holds one per login. Removing a router's last member leaves the router empty, ready to take members again; a name that routers list but nothing defines can be given members too.

A dialog's button stays off until nothing is missing, and it says what still is. A router that holds other routers is stored in a routing group (a provider group that calls this proxy); if there is none yet, the dialog explains it and stages its creation with your change. A group's priority and Disable are under Advanced on its card, with the routers disabling it would stop.

`+ New router` is at the top left of the graph, and in the list view.

## Using the graph

- **Layout:** *By router* (default) gives each top router its own lane, with shared routers and models repeated and marked `⧉ shared`. *Combined* draws each once. The choice is remembered.
- **Who connects what:** follow the colour, or read the number where several connections arrive at one card. `Used by` shows the routers that list a shared card; an outlined number means it lists it switched off. Hovering or focusing a card or connection lights its whole path.
- **Switched off:** what you turned off, and everything reached only through it, is grey, dashed and says `off`.
- **Not in use:** what can only be reached through a link that cannot answer is faded and dashed. By router judges each lane on its own; Combined marks only what no enabled router gets to.
- **State** is the line style and a symbol, never only colour: dotted `off`, `✕` cannot answer, `!` provider off, moving dashes `loop`, long dashes `backup`.
- **Add a member:** drag a model or router onto a router (on touch, by its handle), or use `+` or the `⋯` menu, which work from the keyboard.
- **Change or remove:** select a router, a connection, a model or a provider; the actions are in the details panel.
- **Move around:** drag the background, scroll to zoom, `Fit` to see everything. With the canvas focused: arrows pan, `+`/`-` zoom, `0` fits. Arrows move between focused cards. `Ctrl+Z` takes back the last staged step.
- Edits are staged. Nothing is written until you review the diff and confirm it.

Read [docs/LIMITATIONS.md](docs/LIMITATIONS.md) for what native routing can and cannot do.

## Compatibility

Plugin ABI v1, plugin id `router-studio`. 0.3.2 is tested on Linux x86-64 with cliproxy-rs 0.4.8 and headless Chrome. CLIProxyAPI (Go) 8.0.35 was tested with 0.1.0 only. Other platforms and browsers are untested.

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

## Upgrade

On cliproxy-rs 0.4.8 no restart is needed (observed with v0.1.0 to v0.2.0, v0.2.0 to v0.3.0, v0.3.0 to v0.3.1 and v0.3.1 to v0.3.2, with fake data). Plugins are picked up by file name, and the highest version wins, also over an unversioned `router-studio.so`.

1. Copy the new library next to the old one as `router-studio-v0.3.2.so`. Do not overwrite a loaded file. Nothing changes yet.
2. Switch the plugin off and on again; the config ends up byte for byte as before. Models keep being routed, only the editor is briefly unavailable.

   ```sh
   for on in false true; do
     curl -X PATCH -H "Authorization: Bearer $KEY" -d "{\"enabled\":$on}" \
       http://<proxy>/v0/management/plugins/router-studio/config
   done
   ```

3. `GET /v0/management/plugins` should report version `0.3.2`; reload the page.

Any other real change to the config also triggers the switch (`touch` does not). To roll back, delete the new file and repeat step 2. Setting `store-version` to the old version is not enough while the newer file is there. This was not tested on the Go CLIProxyAPI.

## Uninstall

Delete `router-studio*.so`, remove `plugins.configs.router-studio` from the config, and restart. Routers are ordinary config entries and stay. Members you disabled stay as comments.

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
node e2e/run.mjs        # list, graph, layout and first-run checks in headless Chrome (several minutes)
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
| `ui/app.js` | Loading, staging, saving and the list view |
| `ui/graph.js` | The graph view and the routers panel |
| `ui/layout.js` | Where cards go and how connections run |
| `ui/manage.js` | Router actions menu and nested-router dialogs |
