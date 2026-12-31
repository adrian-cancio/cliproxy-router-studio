# What native CLIProxy can and cannot do

Router Studio only edits the proxy's own config, so it cannot do more than the proxy does. File references are to [cliproxy-rs v0.4.8](https://github.com/vayungodara/cliproxy-rs/tree/v0.4.8), under `crates/`. "Observed" means seen with real requests to fake upstreams on that binary.

## What a router is

| Building block | Behaviour | Evidence |
| --- | --- | --- |
| Several `models` entries with one `alias` in an OpenAI-compatible group | A pool. Each request starts at the next member; if a member fails, the following one is tried in the same request. | `cpa-core/src/registry/dynamic.rs:1810`, `cpa-server/src/dispatch.rs:1191`, observed |
| A group whose `base-url` is the proxy itself | Routers of routers. Each level is a new HTTP request to the proxy. | observed |
| `oauth.model-alias` | One model per alias and login channel. Further entries with the same alias are dropped. `fork` keeps the original name; `force-mapping` reports the alias in replies. | `cpa-core/src/registry/dynamic.rs:440` |
| The same alias in two groups with different `priority` | The higher priority is used; the lower one only when it cannot answer. This is the only ordered fallback. | `cpa-core/src/config/credentials.rs:803`, observed |

## Not supported natively

- **No per-member weight.** `weight` belongs to credentials. Listing a member twice does not give it a bigger share (observed).
- **No ordered fallback inside a pool.** Members rotate; the order in the file is not a preference.
- **`routing.strategy` does not order pool members.** With `fill-first` they still rotate (observed). It chooses between credentials.
- **Session affinity does not pin a pool member.** Two requests with the same `x-session-id` still alternated (observed). It binds sessions to credentials.
- **No jump from one router to another on failure**, other than the priority tiers above or listing a router as a member of another.
- **No per-member or per-router off switch.** Disabling comments the entry out (`# ` for a member, `#~ ` for a whole router). A provider group does have `disabled: true`.
- **No cycle protection.** A router that reaches itself sends requests to itself until they fail; a two-router loop took about 30 seconds and more than 17,000 internal requests to answer 500 (observed). Router Studio warns before you apply one.

## Empty routers and replacing

- **Native config has no empty router.** Removing the last member keeps the name in a comment, `# router-studio empty router: NAME`. A request for it is refused and a router that lists it skips it (observed: HTTP 400 directly, the other member through a parent). Deleting the comment forgets the router. The Go host moves the comment out to its list's key; the editor still reads it there (observed, 8.1.40).
- Replacing a model within one list changes only its `name`, so other fields of the entry stay. Moving to another list writes a new entry and does not carry them over.

## Behaviour worth knowing

- A member that no provider offers is skipped silently while another member works.
- After a failure the proxy may cool a member down and leave it out for a while, unless cooling is disabled.
- A group that calls the proxy must use one of the proxy's client API keys. Router Studio copies the first one into a group it creates.

## Limits of this editor

- A routing group is recognised when its `base-url` is `localhost`, `127.0.0.1`, `::1`, `0.0.0.0` or the host you opened the page with, on the proxy's port. A container or LAN name that is neither shows as an ordinary provider.
- Lists using YAML anchors, aliases or multi-line inline style are left for you to edit by hand.
- Routing settings (strategy, affinity) are shown, not edited.
- Weights, cooling, prefixes and excluded models are not edited.
- What a login offers comes from the proxy's `auth-files` and `model-definitions` endpoints. A model the proxy lists can still be refused by the provider (plan or quota).
- Models contributed by other plugins or remote catalogs are only known when a login lists them.
- Commented-out members are recognised when written as a list item (`# - name: …` followed by `#   alias: …`).
- Trailing comments inside a diff line are shown as `# …`, and unknown values as `•••`.

## Limits of the graph

- "Off" and "not in use" come from the config, not from traffic. A router switched off by every router that lists it still answers to its own name, so Combined keeps it live.
- A routing group created from a dialog calls `http://127.0.0.1:<port>/v1`. For another address, create the group from the panel first.
- The dialogs refuse a new router named like an existing model; the List view's inline form does not check this, nor offer to create a routing group.
- A connection is one config entry. There is no order or weight to drag: members of one router rotate. "Backup" marks only what `priority` between provider groups does.
- The graph does not tell whether a provider is cooling down or out of quota right now; "cannot answer" means the config and the login list leave nothing to call.
- Positions are computed, not saved: cards cannot be moved by hand.
- There are six colours. With more routers they repeat; the number on the card and where connections arrive tells them apart.
- Connections may cross, but never share a start, an end or a stretch of line. With dozens of routers, long ones are hard to follow by eye: hover, "Only this" or the search help. Tested with about 40 routers, not hundreds.
- "By router" repeats shared routers and models in every lane, so it grows with the sharing. Above about 250 cards the combined layout is the default.
- Connections are clicked, not focused. From the keyboard, the same actions are in the details of the router that holds the member. Screen readers have not been tested.
- On a phone, models and routers fit side by side; who serves each model is written under its name, and that column is off to the right.
- A new channel for a login alias cannot be chosen until the proxy reports a login or an alias for it.

## Testing

The **Test** button is the page calling `POST /v1/chat/completions` on the proxy that served it: one non-stream message, `max_tokens: 16`, no retries, given up after 30 seconds. Nothing runs in the background. It has been tried only against fake upstreams, on cliproxy-rs 0.4.8 and CLIProxyAPI (Go) 8.1.41.

- **It calls a name, not a connection.** A router's name is answered by whichever member or backup the proxy picks, so one success says nothing about the others. A member's name is answered by whichever credential or provider serves it, which may not be the one in that row.
- **Some members cannot be called.** A provider's own model name is often not offered to clients; the page sends nothing then. A login alias without `fork` hides the original name, and the proxy answers that it does not know it.
- **It is a real request,** like any client's: it uses quota, and a failure may cool a member down.
- **The output cap is a request.** A provider may ignore it: cliproxy-rs removes it for Sign in with ChatGPT (`cpa-exec/src/codex_request.rs`, `siwc_body`). A provider that refuses `max_tokens` will fail the test while other requests work.
- **It tests the saved config.** Names that are only staged are not sent, and nothing is sent if the config changed since the page read it.
- **A loop is refused only if the page can see it.** It sends nothing for a router that leads back to itself, but it does not know about a loop through an address it does not recognise as this proxy.
- **A failure is not explained.** The page shows the HTTP status, a fixed category for it and the time, never the text the proxy or provider sent, which can carry account details. Read the proxy's log for that.
- **The client key is read from the saved YAML by the page.** It reads `access.api-keys` written as an ordinary list. With anchors, aliases, block or multi-line values, or an inline `access:`, it says it cannot read it and sends nothing.

## Keys

The preview route receives the config, keys included, from your own browser through your own proxy. It keeps and logs nothing, and both hosts leave management requests out of request logging (`cpa-server/src/request_logging.rs`; Go `internal/api/middleware/request_logging.go`). For the Test button the page takes the first client key from the saved config it already holds, sends it only to its own origin, refuses redirects, and stores it nowhere.

## Saving

Saving uses `PUT /v8/management/config.yaml` with `If-Match`, so a config changed since it was read is refused (HTTP 412). Undo is kept only in the open page, for the last apply.

**cliproxy-rs 0.4.8** stores the upload as sent. It also appends the file's trailing comments to every upload (`cpa-server/src/management.rs:1191`); Router Studio leaves them out of the request so they are not duplicated. A change that would touch them is refused.

**The Go CLIProxyAPI** rewrites the whole file on every save, also from its own editor: it re-indents, expands inline entries and moves comments. With 8.1.40, the whole browser, fixture and random-edit suites passed: commented members and routers were read back, and undo restored them. With 8.0.35, in one hand-made case it moved a comment block between the lines of the following entry. If the stored file differs from the preview, the page says so and offers undo.

**The Go CLIProxyAPI deletes a login channel with nothing switched on** (observed, 8.1.40). The next time it saves its own config, for any reason (its control panel, a plugin toggle, a store install), a `model-alias` channel whose entries are all switched off, or that only holds an empty router's comment, is removed with its comments. Saving from Router Studio keeps them, and so does restarting the proxy. The editor warns when a config is in that state. Keep one entry of that channel switched on, or expect to create the router again. Routing groups are not affected (observed), nor is cliproxy-rs.

The stale-write check protects against changes made before the upload starts. It relies on the proxy's `If-Match` for anything in between.
