# What native CLIProxy can and cannot do

Router Studio only edits the proxy's own config, so it cannot do more than the proxy does. The one thing it observes, if you turn it on, is [live traffic](#live-traffic). File references are to [cliproxy-rs v0.4.8](https://github.com/vayungodara/cliproxy-rs/tree/v0.4.8), under `crates/`. "Observed" means seen with real requests to fake upstreams on that binary.

## What a router is

| Building block | Behaviour | Evidence |
| --- | --- | --- |
| Several `models` entries with one `alias` in an OpenAI-compatible group | A pool. Each request starts at the next member; if a member fails, the following one is tried in the same request. | `cpa-core/src/registry/dynamic.rs:1810`, `cpa-server/src/dispatch.rs:1191`, observed |
| A group whose `base-url` is the proxy itself | Routers of routers. Each level is a new HTTP request to the proxy. | observed |
| `oauth.model-alias` | One model per alias and login channel. Further entries with the same alias are dropped. `fork` keeps the original name; `force-mapping` reports the alias in replies. | `cpa-core/src/registry/dynamic.rs:440` |
| The same alias in two groups with different `priority` | The higher priority is used; the lower one only when it cannot answer. This is the only ordered fallback; **Backup order** writes it, see below. | `cpa-core/src/config/credentials.rs:803`, observed |

## Backup order

Observed with real requests to fake upstreams on cliproxy-rs 0.4.8 and CLIProxyAPI (Go) 8.1.41, with the same results unless said:

| Situation | What happens |
| --- | --- |
| The first level answers | No other level receives anything. |
| It answers 401, 402, 403, 404, 408, 429, 500, 502, 503 or 529 | The same request is tried on the next level, streamed requests included (checked with 500). |
| It answers 400, 413 or 422 | The error is returned. No other level is tried. |
| It answers 400 and says the model is not supported | The next level answers. |
| It answers 429 with `Retry-After: 40` | The next level answered at 0 s and 20 s; the first one again at 45 s. |
| Its account or provider is disabled, or nothing defines its name | The next level answers. |
| Several members share a level and one fails | The others of that level are tried before the next level. |
| Every level fails | The last error is returned. |
| It recovers, with cooling on | It was used again after about 60 s following a 500, and after about 1 s (cliproxy-rs) or 10 s (Go) following a 429 without `Retry-After`. |
| It recovers after a 401 or 404, with cooling on | Still not used 90 s later. The cliproxy-rs source leaves it out for 30 minutes after 401–403 and 12 hours after 404 (read, not timed). |
| It recovers, with session affinity on | **A session that moved to a backup stays on it** until it has been idle for `session-affinity-ttl`; each request renews that. A new session goes to the first level. A request without a session header is matched by its text. |
| A member is put where another failed, with cooling on | Where a group holds one member of a router, the proxy remembers its failure under the router name, not the model. Saving from Router Studio makes it forget first ([below](#forgetting-a-failure)); edited any other way, the healthy model is left out until the pause ends. |
| `routing.retry.max-retry-credentials` is set | It counts accounts per request, levels included: with `1`, the request that fails does not reach the backup. |

Failures of one router's member did not take a shared routing group out for the other routers that use it (checked with 401, 404, 429 and 500).

### Forgetting a failure

A routing group is one login as far as the proxy knows. When it holds **one** member of a router, that member's failure is filed under the **router name asked for**, not the model behind it (with several members of the router in one group, each is filed under its own name): the key is (credential, name), `Scheduler::cooldowns` in cliproxy-rs (`cpa-server/src/scheduler.rs`, named by `state_model` in `cpa-core/src/registry/dynamic.rs`) and `Auth.ModelStates` in Go (`stateModelForExecution` in `sdk/cliproxy/auth/conductor_models.go`). So a swap of two levels right after a failure answered HTTP 503 with a healthy model in front: after 401–404 and 500 on both hosts, and with HTTP 429 on Go. Routers above the changed one remember its failures the same way, under their own names. Login channels and real providers are not affected: their failures are about the model they were asked for.

When a saved change (an apply or an undo) puts a model in a routing group where it was not, or changes what a router above could answer, Router Studio saves **twice**:

1. your change, plus `disable-cooling: true` in the routing groups concerned. Both hosts then drop what they remember for those groups (`clear_disabled_cooldowns`; `clearDisabledCooldownStates`);
2. a second and a half later, your change as shown, which puts each line back as it was.

Observed on cliproxy-rs 0.4.8 and CLIProxyAPI 8.1.41: the healthy model answered the next request, and the failing provider and the other routing groups kept their pauses (logins do not read a group's setting). The review, the undo dialog and the backup order dialog name the groups before you confirm. `POST /v0/management/reset-quota` is not used: it did not help on Go (503 after it, for every status but 429).

What this does not cover:

- **Other routers in the same groups** lose their pauses there too; the dialog names them. One that still fails is tried once and left out again.
- **A request still in flight** when you save could leave the failure behind again when it ends (not tested). Switch the new member off, apply, switch it on and apply.
- **A group written inline, without a name, or sharing its name with a provider** is not touched (both hosts read a group's settings by name); the dialog says so.
- **The proxy applies each save in the background.** The page waits 1.5 s between the two, and for that long the groups concerned pause nothing; a proxy too busy to apply the first one in that time might not forget (not seen).
- **Only changes saved from this page.** Editing the file, another tool, or a model changed inside a provider leaves the memory as it was.
- **If the second save does not happen** (the page is closed, or the config changed in between), `disable-cooling: true` stays in those groups and their members are no longer paused after failing. The page says which when it can; remove the line or undo.
- With `disable-cooling: true` kept for good instead, a request with `max-retry-credentials: 1` never reached the backup, and with everything failing, nested routers and `request-retry: 3`, one request made 40 internal calls. That is why it is not left in.

### How the editor writes it

- A level is one priority. A group that also holds other routers is never re-prioritised: the entry moves to a group with that priority, created (`routers`, `routers-backup`) when there is none. A group whose entries all belong to the router may simply change priority.
- Members of one level are gathered in one group, because only one list is sure to rotate. **Two lists with the same priority take turns only under `round-robin` or `weighted-round-robin`**: with `fill-first`, and with cliproxy-rs's default when `routing.strategy` is unset (`soonest-reset`), one of them got every request. The editor says so when a level is left split.
- A login alias stays where it is whenever the order allows, with the backups placed below it. When it has to become a backup of another login, its entry moves into a routing group and is called by the model's own name, so anything else that serves that name can answer too; the editor names them. `fork` and `force-mapping` do not exist there, and replies are no longer renamed to the router's name by that entry.
- A provider outside this proxy keeps its priority if it serves anything else; the editor refuses an order that would need to change it.
- Disabled members, and members ignored by the proxy, have no level and are not touched. If a login's used entry has to move, its ignored ones are switched off first, or they would start getting requests.
- When a change puts two copies of one model on the same level, the extra one is switched off.
- A level that is already split between lists of one priority stays split until something about it changes; the editor says so.
- A provider outside this proxy that serves two members of a router cannot have them on different levels.
- A group emptied by a change is kept, and used again before another is created.
- Priorities set on login files (`priority` in the account) are honoured by the proxy (observed with 5 and -5 against a group at -1) and read for the order, not edited.

## Not supported natively

- **No per-member weight.** `weight` belongs to credentials. Listing a member twice does not give it a bigger share (observed).
- **No ordered fallback inside a pool.** Members rotate; the order in the file is not a preference. Order exists only between priorities, as above.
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
- A connection is one config entry. There is no weight, and order is not dragged on the graph: **Backup order** sets it. "Backup" marks what `priority` between provider groups does.
- "Cannot answer" means the config and the login list leave nothing to call. Cooling down and quota are shown separately, under [Live status](#live-status).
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

## Live status

In the graph it is on the provider cards and in the side panel; the list view shows the summary for each kind of login, without the per-account details. It is what the proxy's `auth-files` list said when the page read it (`cpa-server/src/management/auth_files.rs`; Go `internal/api/handlers/management/auth_files.go`). The page reads it on load, after a save and on **Check again**, and keeps it in memory only. Live status reads no usage records and calls no provider. A **Test** does not read it again: press **Check again** to see what a test changed.

- **Account logins only.** API keys in the config and OpenAI-compatible providers are not in the list, so their cards say "status not reported".
- **It is not kept up to date.** A short cooldown can be over before you look. When a retry time passes, that account or model shows as unknown until you check again.
- **"Ready" means the proxy would try it**, not that the provider will accept the request.
- **Usage is only what the proxy has seen**, for Claude, Codex and Devin logins (`ProviderSupportsQuotaObservation` in Go): Claude and Codex send it with their replies, Devin when the proxy refreshes the sign-in. Do not expect it to survive a restart of the proxy. A limit whose reset time has passed is shown as unknown, not as empty. Usage is as old as "Seen at" says.
- **Per-model usage** is shown when the proxy has it for that model; otherwise the whole account's is shown and labelled so.
- Cooldowns are listed under the model name the provider is asked for. An alias shows its login's status, but may not be matched to a model-only cooldown.
- The Go host marks a whole login when every model it was asked for is cooling down. The page shows the login as ready and lists those models as cooling down, since other models can still be asked for.
- With cooling disabled (`routing.cooldown.disable-cooling`), a failing account gets no cooldown, so it can keep showing as ready.
- Only known states and reason codes are shown; the proxy's free-text messages and everything else in the list are discarded.

## Live traffic

Off by default. With `traffic: true` in `plugins.configs.router-studio` the plugin also declares the `usage_plugin` capability, and the proxy calls it after each upstream attempt. Without it the capability is not declared and no record is sent. It declares nothing that sits in a request's path on either setting.

**What a record carries** (observed on cliproxy-rs 0.4.8 and CLIProxyAPI 8.1.41, fake upstreams): provider, executor, base URL, requested name (`Alias`), model sent upstream (`Model`), model named in the reply, login id and type, the client API key, the upstream key or account (`Source`), session, request and trace ids, start time, latency, time to first byte, token counts, failure status and body, and response headers. Prompts and answers are not in it. Of all this the plugin reads the provider, the login type, the two model names, success or failure, the status, the latency, the trace id, and from the reply headers the `X-CPA-TRACE-ID` one (and whether there was any header at all).

**What can be attributed**

| Connection | Told apart by |
| --- | --- |
| Router → member in a provider group | group's provider key, router name (bare or with the group's prefix), member name |
| Router → login model | login channel, router name, model |
| Model → provider or login | provider key or channel, and the model |

Names are compared without case or a thinking suffix such as `(high)`, because records carry the name as the client typed it.

**Which router a call started at**

Each level of nested routers is a new request from the proxy to itself, with its own record, request id and trace id; no parent id is given, and session ids are derived from the conversation, so they do not link levels. What does: the reply to each level carries `X-CPA-TRACE-ID`, which ends in the trace id of the request that level made, and the record holds those reply headers (observed on cliproxy-rs 0.4.8 and CLIProxyAPI 8.1.41 with plain, streamed, failed and websocket requests; the Go sources have the header since 7.2.84, but no older host was run). Records are joined on that, never on time or token counts, so identical calls at the same moment stay apart. Levels report deepest first; retries and backups made inside one request share its trace id and stay with it.

In **By router** a lane counts only the chains that started at its router. **Combined**, the list view and the details panel add all callers.

- A request a client sends straight to a nested router gets a dashed lane that starts at that router, 30 s after it was answered: until then its caller's record could still come. A caller that is later than that still moves it, for up to two minutes. One whose record comes later still (a client that takes more than two minutes to read the rest of an answer) is counted on its own, and the request it made stays in the nested router's lane.
- **Counted in no lane**, with the number shown above the graph:
  - calls to a nested router where every attempt failed and no caller was named: a backup may still be running, so it cannot be told whether a router made them;
  - levels under a call that got no reply (given up or cut off before an answer), since nothing names the request it made, and other calls for the same name that began meanwhile. The Go host reports a call the client gave up as a `499` failure, cliproxy-rs as an answer without tokens;
  - calls for which the matching limits were exceeded: 4,096 requests waiting, 1,024 calls without reply remembered, 32 connections or minutes within one waiting request, 64 links within one chain (a loop between routers, or a very long websocket), 4,096 rows of settled counts;
  - calls already running when counting started or was cleared, for names that routers call.
- Calls that started at a name that is no router are listed as such.
- Where a level's reply names no request (a proxy or executor that does not send the header), the levels below it are in no lane.
- A group that reaches this proxy by an address the editor does not recognise is drawn as a plain provider. Its calls are still joined, but if none got a reply in the window, the router it calls may show them in its own lane.

**What cannot**

- **Which account** of a login or provider answered: accounts are added together on purpose, since naming them means keeping account names.
- **Two groups with the same name** give records with the same provider key. Their connections show no numbers and the calls are listed as on no line.
- **A call is counted when it ends.** A long streamed answer shows up only once it is over.
- **A call is an attempt.** When a member fails and the proxy tries another, both count, and the share is of attempts.
- **Failures that never reach a provider** are not recorded at all: an unknown model, no usable credential, or a member skipped while cooling.
- **A direct request** for a model with no router leaves a count on the model's line only, or appears under "on no line" if the model is not drawn.
- **Provider API keys** (`claude`, `codex`, `gemini` sections) record the provider as the family name and login type `apikey`. Matched on that; checked end to end with a `gemini` key, the other families only for what their records carry.
- Counts follow the names of the router, the member and its provider group. After a rename or a move, including a backup order that moves a member to another group, earlier calls stay under the old names until they age out and are listed as on no line. While the change is only staged they stay on their connections.
- A **Test** is a request like any other, so it is counted too.

**What it costs.** The proxy delivers records in the background (cliproxy-rs spawns a task, the Go host queues them), so an answer does not wait. Delivering them is still work. Measured on cliproxy-rs 0.4.8, fake upstreams, a request through two router levels (three records), 20 in parallel:

| | No usage plugin | A usage plugin that does nothing | Live traffic on |
| --- | --- | --- | --- |
| Proxy CPU per request | 3.4–3.7 ms | 4.6–5.0 ms | 4.5–4.9 ms |

The extra CPU is the proxy's cost of calling any usage plugin; counting itself takes about 15 µs per record. A single request at a time was no slower (median 5.6–6.2 ms off, 5.7–6.5 ms on), but under full load cliproxy-rs served roughly 10–25% less in most runs. Proxy memory stayed at 39–41 MB over 16,350 records; joining the levels added about 4 MB under that load, with no measurable change in throughput against the previous build. At most 1,024 connections are kept, however many names arrive, and with every matching table full the plugin held about 23 MB more. On CLIProxyAPI 8.1.41 the same test used 5.6–5.8 ms of proxy CPU per request off and 6.2–6.3 ms on, and throughput stayed within the variation between runs.

Counters are per minute, so "last 5 minutes" is the current minute and the four before it. At most 1024 distinct connections are kept; beyond that new ones are left out and the page says how many calls. Counts are lost when the proxy restarts, and are never written to disk. To join levels, trace ids are kept in memory as keyed hashes: for two minutes after a request is answered, ten after its last failed attempt, and then dropped by the next record or page refresh. Switching the whole plugin off stops records reaching it, but a proxy that keeps the library loaded may keep the counts already held until it restarts.

## Keys

The preview route receives the config, keys included, from your own browser through your own proxy. It keeps and logs nothing (the traffic route only returns counters), and both hosts leave management requests out of request logging (`cpa-server/src/request_logging.rs`; Go `internal/api/middleware/request_logging.go`). For the Test button the page takes the first client key from the saved config it already holds, sends it only to its own origin, refuses redirects, and stores it nowhere.


## Saving

Saving uses `PUT /v8/management/config.yaml` with `If-Match`, so a config changed since it was read is refused (HTTP 412). Undo is kept only in the open page, for the last apply.

**cliproxy-rs 0.4.8** stores the upload as sent. It also appends the file's trailing comments to every upload (`cpa-server/src/management.rs:1191`); Router Studio leaves them out of the request so they are not duplicated. A change that would touch them is refused.

**The Go CLIProxyAPI** rewrites the whole file on every save, also from its own editor: it re-indents, expands inline entries and moves comments. With 8.1.40, the whole browser, fixture and random-edit suites passed: commented members and routers were read back, and undo restored them. With 8.0.35, in one hand-made case it moved a comment block between the lines of the following entry. It also indents switched-off entries under the entry above them, and 8.1.41 was seen to put them between its lines (observed with random edits). The editor reads them as entries of their own; where they sit inside another entry, the next change moves them just below it. If the stored file differs from the preview, the page says so and offers undo.

**The Go CLIProxyAPI deletes a login channel with nothing switched on** (observed, 8.1.40). The next time it saves its own config, for any reason (its control panel, a plugin toggle, a store install), a `model-alias` channel whose entries are all switched off, or that only holds an empty router's comment, is removed with its comments. Saving from Router Studio keeps them, and so does restarting the proxy. The editor warns when a config is in that state. Keep one entry of that channel switched on, or expect to create the router again. Routing groups are not affected (observed), nor is cliproxy-rs.

The stale-write check protects against changes made before the upload starts. It relies on the proxy's `If-Match` for anything in between.
