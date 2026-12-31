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
- "Cannot answer" means the config and the login list leave nothing to call. Cooling down and quota are shown separately, under [Live status](#live-status).
- Positions are computed, not saved: cards cannot be moved by hand.
- There are six colours. With more routers they repeat; the number on the card and where connections arrive tells them apart.
- Connections may cross, but never share a start, an end or a stretch of line. With dozens of routers, long ones are hard to follow by eye: hover, "Only this" or the search help. Tested with about 40 routers, not hundreds.
- "By router" repeats shared routers and models in every lane, so it grows with the sharing. Above about 250 cards the combined layout is the default.
- Connections are clicked, not focused. From the keyboard, the same actions are in the details of the router that holds the member. Screen readers have not been tested.
- On a phone, models and routers fit side by side; who serves each model is written under its name, and that column is off to the right.
- A new channel for a login alias cannot be chosen until the proxy reports a login or an alias for it.

## Live status

It is what the proxy's `auth-files` list said when the page read it (`cpa-server/src/management/auth_files.rs`; Go `internal/api/handlers/management/auth_files.go`). The page reads it on load, after a save and on **Check again**, and keeps it in memory only. It reads no usage records and calls no provider.

- **Account logins only.** API keys in the config and OpenAI-compatible providers are not in the list, so their cards say "status not reported".
- **It is not kept up to date.** A short cooldown can be over before you look. When a retry time passes, that account or model shows as unknown until you check again.
- **"Ready" means the proxy would try it**, not that the provider will accept the request.
- **Usage is only what the proxy has seen**, for Claude, Codex and Devin logins (`ProviderSupportsQuotaObservation` in Go): Claude and Codex send it with their replies, Devin when the proxy refreshes the sign-in. Do not expect it to survive a restart of the proxy. A limit whose reset time has passed is shown as unknown, not as empty. Usage is as old as "Seen at" says.
- **Per-model usage** is shown when the proxy has it for that model; otherwise the whole account's is shown and labelled so.
- Cooldowns are listed under the model name the provider is asked for. An alias shows its login's status, but may not be matched to a model-only cooldown.
- The Go host marks a whole login when every model it was asked for is cooling down. The page shows the login as ready and lists those models as cooling down, since other models can still be asked for.
- With cooling disabled (`routing.cooldown.disable-cooling`), a failing account gets no cooldown, so it can keep showing as ready.
- Only known states and reason codes are shown; the proxy's free-text messages and everything else in the list are discarded.

## Keys

The preview route receives the config, keys included, from your own browser through your own proxy. It keeps and logs nothing, and both hosts leave management requests out of request logging (`cpa-server/src/request_logging.rs`; Go `internal/api/middleware/request_logging.go`).

## Saving

Saving uses `PUT /v8/management/config.yaml` with `If-Match`, so a config changed since it was read is refused (HTTP 412). Undo is kept only in the open page, for the last apply.

**cliproxy-rs 0.4.8** stores the upload as sent. It also appends the file's trailing comments to every upload (`cpa-server/src/management.rs:1191`); Router Studio leaves them out of the request so they are not duplicated. A change that would touch them is refused.

**The Go CLIProxyAPI** rewrites the whole file on every save, also from its own editor: it re-indents, expands inline entries and moves comments. With 8.1.40, the whole browser, fixture and random-edit suites passed: commented members and routers were read back, and undo restored them. With 8.0.35, in one hand-made case it moved a comment block between the lines of the following entry. If the stored file differs from the preview, the page says so and offers undo.

**The Go CLIProxyAPI deletes a login channel with nothing switched on** (observed, 8.1.40). The next time it saves its own config, for any reason (its control panel, a plugin toggle, a store install), a `model-alias` channel whose entries are all switched off, or that only holds an empty router's comment, is removed with its comments. Saving from Router Studio keeps them, and so does restarting the proxy. The editor warns when a config is in that state. Keep one entry of that channel switched on, or expect to create the router again. Routing groups are not affected (observed), nor is cliproxy-rs.

The stale-write check protects against changes made before the upload starts. It relies on the proxy's `If-Match` for anything in between.
