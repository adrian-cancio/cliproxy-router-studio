'use strict';
/* Live account status: what the proxy reports right now, read-only, from its account
   list. It is kept in memory only, shown apart from what the config says, and read on
   load and on request. Only the fields picked in `read` are ever kept. */

const Live = (() => {
  const S = {
    en: {
      title: 'Right now', checked: w => `Checked at ${w}`, at: w => `at ${w}`, again: 'Check again',
      ready: 'ready', cooling: w => `cooling until ${w}`, error: 'error', off: 'disabled', unknown: 'unknown',
      signIn: 'error: sign in again', signInHint: 'The provider refused this sign-in. Log in to it again in the proxy.',
      stale: 'unknown: the retry time has passed, check again',
      readyOf: (n, of) => (n ? `${n} of ${of} ready` : `none of ${of} ready`),
      many: { cooling: (n, w) => `${n} cooling${n > 1 ? ', first' : ''} until ${w}`, error: n => `${n} with an error`, off: n => `${n} disabled`, unknown: n => `${n} unknown` },
      models: (n, w) => `${n} ${n === 1 ? 'model' : 'models'} cooling${n > 1 ? ', first' : ''} until ${w}`,
      wholeScope: 'whole account', modelScope: 'only this model',
      coolingHint: 'Cooling: the proxy leaves it out until that time.',
      why: { quota: 'usage limit reached', credential_quota: 'usage limit reached', unauthorized: 'sign-in refused', invalid_grant: 'sign-in refused', payment_required: 'refused for payment or plan', not_found: 'model or address not found', transient_error: 'temporary provider error', transient_rate_limit: 'too many requests at once', cloudflare_challenge: 'blocked by a Cloudflare check', model_not_supported: 'this account does not offer the model', token_expired: 'sign-in expired' },
      notReported: 'no status', noAccount: 'no account to check',
      loginsOnly: 'The proxy only reports live status for account logins, not for API keys or providers.',
      noLogins: 'The proxy lists no account logins, so there is no live status to show.',
      noUsageKind: 'The proxy does not report usage limits for this kind of account. It does for Claude, Codex and Devin.',
      noUsageYet: 'No usage seen yet. It usually appears after this account answers a request.',
      window: m => (m === 300 ? '5-hour limit' : m === 10080 ? 'Weekly limit' : m === 1440 ? 'Daily limit' : !m ? 'Usage limit' : m % 1440 === 0 ? `${m / 1440}-day limit` : `${Math.round(m / 60)}-hour limit`),
      used: n => `${n}% used`, noNumber: 'usage not reported', reached: 'limit reached', resets: w => `resets ${w}`,
      outdated: 'has reset since it was seen; current usage unknown',
      seen: w => `Seen at ${w}`, seenModel: w => `Seen with this model at ${w}`, seenAccount: w => `Whole account, seen at ${w}`,
      recent: (ok, failed) => `Last 3 h 20 min: ${ok} answered, ${failed} failed`,
    },
    es: {
      title: 'Ahora mismo', checked: w => `Comprobado a las ${w}`, at: w => `a las ${w}`, again: 'Volver a comprobar',
      ready: 'lista', cooling: w => `en pausa hasta ${w}`, error: 'error', off: 'desactivada', unknown: 'sin datos',
      signIn: 'error: inicia sesión de nuevo', signInHint: 'El proveedor ha rechazado esta sesión. Vuelve a iniciarla en el proxy.',
      stale: 'sin datos: la hora de reintento ya ha pasado, vuelve a comprobar',
      readyOf: (n, of) => (n ? `${n} de ${of} ${n === 1 ? 'lista' : 'listas'}` : `ninguna de ${of} lista`),
      many: { cooling: (n, w) => `${n} en pausa${n > 1 ? ', la primera' : ''} hasta ${w}`, error: n => `${n} con error`, off: n => `${n} ${n === 1 ? 'desactivada' : 'desactivadas'}`, unknown: n => `${n} sin datos` },
      models: (n, w) => `${n} ${n === 1 ? 'modelo' : 'modelos'} en pausa${n > 1 ? ', el primero' : ''} hasta ${w}`,
      wholeScope: 'toda la cuenta', modelScope: 'solo este modelo',
      coolingHint: 'En pausa: el proxy no la usa hasta esa hora.',
      why: { quota: 'límite de uso alcanzado', credential_quota: 'límite de uso alcanzado', unauthorized: 'sesión rechazada', invalid_grant: 'sesión rechazada', payment_required: 'rechazado por pago o plan', not_found: 'modelo o dirección no encontrados', transient_error: 'error temporal del proveedor', transient_rate_limit: 'demasiadas peticiones a la vez', cloudflare_challenge: 'bloqueado por una comprobación de Cloudflare', model_not_supported: 'esta cuenta no ofrece el modelo', token_expired: 'sesión caducada' },
      notReported: 'sin estado', noAccount: 'no hay cuenta que comprobar',
      loginsOnly: 'El proxy solo informa del estado de las cuentas con sesión iniciada, no de claves API ni proveedores.',
      noLogins: 'El proxy no tiene ninguna cuenta con sesión iniciada, así que no hay estado que mostrar.',
      noUsageKind: 'El proxy no informa de los límites de uso de este tipo de cuenta. Sí lo hace con Claude, Codex y Devin.',
      noUsageYet: 'Aún no hay datos de uso. Suelen aparecer cuando la cuenta responde una petición.',
      window: m => (m === 300 ? 'Límite de 5 horas' : m === 10080 ? 'Límite semanal' : m === 1440 ? 'Límite diario' : !m ? 'Límite de uso' : m % 1440 === 0 ? `Límite de ${m / 1440} días` : `Límite de ${Math.round(m / 60)} horas`),
      used: n => `${n} % usado`, noNumber: 'uso no informado', reached: 'límite alcanzado', resets: w => `se renueva ${w}`,
      outdated: 'se ha renovado desde que se vio; uso actual desconocido',
      seen: w => `Visto a las ${w}`, seenModel: w => `Visto con este modelo a las ${w}`, seenAccount: w => `Toda la cuenta, visto a las ${w}`,
      recent: (ok, failed) => `Últimas 3 h 20 min: ${ok} respondidas, ${failed} fallidas`,
    },
  };
  const s = () => S[lang];

  /* ---- reading the account list ---- */

  const REASONS = Object.keys(S.en.why);
  /** Status messages with a known meaning. Anything else may quote the provider and is dropped. */
  const MESSAGES = { unauthorized: 'unauthorized', invalid_grant: 'invalid_grant', payment_required: 'payment_required', not_found: 'not_found', quota: 'quota', 'quota exhausted': 'quota', 'cloudflare challenge': 'cloudflare_challenge', model_not_supported: 'model_not_supported', 'transient upstream error': 'transient_error' };
  const OBSERVED = ['claude', 'codex', 'devin'];
  const str = v => (typeof v === 'string' ? v.trim() : '');
  const date = v => { const at = Date.parse(str(v)); return at > 0 ? at : null; };
  const number = v => (str(v) !== '' && Number(v) >= 0 && Number.isFinite(Number(v)) ? Number(v) : null);
  /** Epoch seconds or an RFC 3339 time, as the providers send either. */
  const moment = v => (number(v) === null ? date(v) : number(v) * 1000 || null);
  const count = v => (Number.isFinite(v) && v > 0 ? v : 0);

  /** The usage windows one snapshot really reports; a missing number stays `null`. */
  function windows(provider, signals, observedAt) {
    const values = new Map(Object.entries(signals || {}).map(([k, v]) => [k.toLowerCase(), str(v)]));
    const get = k => values.get(k) ?? '';
    const out = [];
    if (provider === 'claude') {
      for (const [label, minutes] of [['5h', 300], ['7d', 10080]]) {
        const p = `anthropic-ratelimit-unified-${label}-`;
        const used = number(get(`${p}utilization`));
        const reset = moment(get(`${p}reset`));
        const status = get(`${p}status`).toLowerCase();
        if (used === null && reset === null && !status) continue;
        out.push({ minutes, used: used === null ? null : Math.round(used * 100), reset, limit: status === 'rejected' || used >= 1 ? 'reached' : null });
      }
    } else if (provider === 'codex') {
      for (const label of ['primary', 'secondary']) {
        const p = `x-codex-${label}-`;
        const used = number(get(`${p}used-percent`));
        const minutes = number(get(`${p}window-minutes`));
        const after = number(get(`${p}reset-after-seconds`));
        const reset = moment(get(`${p}reset-at`)) ?? (after !== null && observedAt ? observedAt + after * 1000 : null);
        // A zero-length window is how "there is no such limit" is said.
        if (minutes === 0 || used === null && reset === null && minutes === null) continue;
        out.push({ minutes, used: used === null ? null : Math.round(used), reset, limit: used >= 100 ? 'reached' : null });
      }
    } else if (provider === 'devin') {
      for (const [label, minutes] of [['daily', 1440], ['weekly', 10080]]) {
        // The proxy writes a percentage even when Devin sent none; a reset time it does not.
        const reset = moment(get(`${label}_quota_reset_at`));
        const left = number(get(`${label}_quota_remaining_percent`).replace('%', ''));
        if (reset === null) continue;
        out.push({ minutes, used: left === null ? null : 100 - left, reset, limit: left === 0 ? 'reached' : null });
      }
    }
    return out;
  }

  function usage(provider, quota) {
    const observedAt = date(quota?.observed_at);
    const found = windows(provider, quota?.signals, observedAt);
    return found.length ? { observedAt, windows: found } : null;
  }

  function account(f, readAt) {
    const provider = str(f.provider || f.type).toLowerCase();
    const message = str(f.status_message);
    return {
      name: str(f.email) || str(f.name),
      provider,
      status: str(f.status),
      off: f.disabled === true || f.status === 'disabled',
      signIn: f.requires_sign_in === true || message === 'unauthorized (refresh token invalid)',
      expired: message === 'token expired',
      // Sent as null by a host that does not keep the cooldowns itself.
      untracked: f.cooldowns === null,
      broken: f.unavailable === true || f.status === 'error',
      reason: MESSAGES[message] || null,
      retryAt: date(f.next_retry_after),
      cooldowns: (Array.isArray(f.cooldowns) ? f.cooldowns : []).map(c => ({
        model: c.scope === 'model' ? str(c.model_key) : '',
        reason: REASONS.includes(c.reason) ? c.reason : null,
        until: date(c.retry_at),
        // A wait that was already over when read ("due at the next request") is not one.
        waiting: date(c.retry_at) - readAt > 1000,
      })),
      recent: (Array.isArray(f.recent_requests) ? f.recent_requests : []).reduce((n, b) => ({ ok: n.ok + count(b.success), failed: n.failed + count(b.failed) }), { ok: 0, failed: 0 }),
      observes: OBSERVED.includes(provider),
      usage: usage(provider, f.quota),
      models: Object.fromEntries(Object.entries(f.model_quotas || {}).map(([model, quota]) => [model, usage(provider, quota)]).filter(([, u]) => u)),
    };
  }

  function read(listing) {
    const files = listing?.files || [];
    const at = date(listing?.observed_at) || Date.now();
    const accounts = files.map(f => account(f, at));
    // Two logins of one person are told apart by their file.
    const names = accounts.map(a => a.name);
    accounts.forEach((a, i) => { if (names.indexOf(a.name) !== names.lastIndexOf(a.name)) a.name = `${a.name} (${str(files[i].name)})`; });
    return { at, accounts };
  }

  /* ---- what it means ---- */

  /** The proxy files cooldowns under the model without its thinking suffix. */
  const bare = model => model.replace(/\([^()]*\)$/, '').toLowerCase();

  /** State of an account, for one model or (without one) for the account as a whole. */
  function state(a, now, model) {
    if (a.off) return { kind: 'off' };
    if (a.signIn) return { kind: 'error', signIn: true };
    const active = a.cooldowns.filter(c => c.until > now);
    const hit = active.find(c => !c.model) || model && active.find(c => c.model && bare(c.model) === bare(model));
    if (hit) return { kind: 'cooling', until: hit.until, reason: hit.reason, scope: hit.model ? 'model' : 'account' };
    const over = a.cooldowns.some(c => c.waiting && c.until <= now && (!c.model || model && bare(c.model) === bare(model)));
    const ready = () => (over ? { kind: 'unknown', passed: true } : { kind: 'ready' });
    if (a.expired) return { kind: 'error', reason: 'token_expired' };
    // The Go host also marks the account, with a model's retry time, when every model it
    // was asked for is cooling down. It can still be asked for others.
    if (active.some(c => Math.abs(c.until - a.retryAt) < 1000)) return ready();
    if (a.broken) {
      if (a.retryAt > now) return { kind: 'cooling', until: a.retryAt, reason: a.reason, scope: 'account' };
      // The wait is over, but the proxy has not been asked since: not the same as ready.
      if (a.retryAt !== null || a.cooldowns.some(c => !c.model)) return { kind: 'unknown', passed: true };
      return { kind: 'error', reason: a.reason };
    }
    return a.status === 'active' && !a.untracked ? ready() : { kind: 'unknown' };
  }

  /** Models cooling down on an account that otherwise works. */
  const paused = (a, now) => (state(a, now).kind === 'ready' ? a.cooldowns.filter(c => c.model && c.until > now) : []);

  function summary(accounts, now) {
    const out = { total: accounts.length, ready: 0, cooling: 0, error: 0, off: 0, unknown: 0, until: null, models: new Set(), modelsUntil: null };
    const earliest = (a, b) => (a === null || b < a ? b : a);
    for (const a of accounts) {
      const at = state(a, now);
      out[at.kind]++;
      if (at.kind === 'cooling') out.until = earliest(out.until, at.until);
      for (const c of paused(a, now)) {
        out.models.add(bare(c.model));
        out.modelsUntil = earliest(out.modelsUntil, c.until);
      }
    }
    // One account that works is enough: the others are only mentioned.
    out.lead = ['ready', 'cooling', 'error', 'off'].find(kind => out[kind]) || 'unknown';
    return out;
  }

  const outdated = (w, observedAt, now) => (w.reset !== null ? w.reset <= now
    : !observedAt || !!w.minutes && now - observedAt > w.minutes * 60000);

  /* ---- showing it ---- */

  let data = null;
  /** The proxy's clock minus this one, so retry times are judged by the proxy's. */
  let skew = 0;
  const now = () => Date.now() + skew;
  const clock = (at, seconds) => {
    const d = new Date(at);
    const time = d.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', second: seconds ? '2-digit' : undefined, hourCycle: 'h23' });
    return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString(lang, { day: 'numeric', month: 'short' })} ${time}`;
  };
  const MARK = { ready: '✓', cooling: '◷', error: '✕', off: '‖', unknown: '?' };
  const TONE = { ready: 'ok', cooling: 'warn', error: 'bad', off: 'muted', unknown: 'muted' };
  // The symbol never wraps away from its word.
  const line = (kind, text) => h('span', { class: `live-state ${TONE[kind]}` }, `${MARK[kind]}\u00a0${text}`);
  const hint = text => h('p', { class: 'hint' }, text);
  const of = channel => data.accounts.filter(a => a.provider === channel.toLowerCase());

  function words(at) {
    if (at.kind === 'cooling') return s().cooling(clock(at.until));
    if (at.signIn) return s().signIn;
    return at.passed ? s().stale : s()[at.kind];
  }

  /** The lines that sum up some accounts, worst news after the good. */
  function summaryLines(accounts) {
    const sum = summary(accounts, now());
    if (!accounts.length) return [['unknown', s().noAccount]];
    const lines = [];
    if (accounts.length === 1) lines.push([sum.lead, words(state(accounts[0], now()))]);
    else {
      lines.push([sum.lead, s().readyOf(sum.ready, sum.total)]);
      for (const kind of ['cooling', 'error', 'off', 'unknown']) if (sum[kind]) lines.push([kind, s().many[kind](sum[kind], sum.until && clock(sum.until))]);
    }
    if (sum.models.size) lines.push(['cooling', s().models(sum.models.size, clock(sum.modelsUntil))]);
    return lines;
  }

  function cardLines(n) {
    return n.type === 'login' ? summaryLines(of(n.channel)) : [['unknown', s().notReported]];
  }

  /** A login with no account says so already; there is nothing to add. */
  const shown = n => data && !(n.type === 'login' && !of(n.channel).length);
  /** The block under a provider card's configured state. Kept short: tall cards spread the graph. */
  const card = n => shown(n) && h('span', { class: 'node-live' },
    cardLines(n).map(([kind, text]) => line(kind, text)));
  /** When the cards' status was read, said once above their column. */
  const when = () => (data ? ` · ${s().at(clock(data.at))}` : '');
  const cardText = n => shown(n) && `${s().at(clock(data.at))}: ${cardLines(n).map(l => l[1]).join(', ')}`;

  const refresh = () => run(async () => {
    say(null);
    take(await getJson(`${MGMT}/auth-files`));
  });

  function header() {
    return [h('h3', {}, s().title),
      h('div', { class: 'row' }, h('span', { class: 'muted' }, s().checked(clock(data.at, true))),
        h('button', { type: 'button', class: 'small act-live-refresh', 'data-key': 'live-refresh', onclick: refresh }, s().again))];
  }

  function usageView(found, seen) {
    return [...found.windows.map(w => {
      const old = outdated(w, found.observedAt, now());
      const bits = old ? [s().outdated] : [
        w.used === null ? (w.limit ? null : s().noNumber) : s().used(w.used),
        w.limit && s().reached,
        w.reset !== null && s().resets(clock(w.reset)),
      ];
      return h('p', { class: `live-usage${!old && w.limit ? ' bad' : ''}` }, h('b', {}, s().window(w.minutes)), ' ', bits.filter(Boolean).join(' · '));
    }), found.observedAt && hint(seen(clock(found.observedAt)))];
  }

  function stateView(a, model) {
    const at = state(a, now(), model);
    const bits = [words(at), at.reason && s().why[at.reason], at.scope && (at.scope === 'model' ? s().modelScope : s().wholeScope)];
    return [h('p', {}, line(at.kind, bits.filter(Boolean).join(' · '))), at.signIn && hint(s().signInHint)];
  }

  function accountView(a, model) {
    const own = model && Object.entries(a.models).find(([name]) => bare(name) === bare(model))?.[1];
    const found = own || a.usage;
    return h('li', { class: 'live-account', 'data-account': a.name },
      h('strong', {}, a.name),
      stateView(a, model),
      !model && paused(a, now()).map(c => h('p', {}, line('cooling', [`${c.model}: ${s().cooling(clock(c.until))}`, c.reason && s().why[c.reason], s().modelScope].filter(Boolean).join(' · ')))),
      found ? usageView(found, own ? s().seenModel : model ? s().seenAccount : s().seen) : hint(a.observes ? s().noUsageYet : s().noUsageKind),
      !model && (a.recent.ok || a.recent.failed) ? hint(s().recent(a.recent.ok, a.recent.failed)) : null);
  }

  const cooling = (accounts, model) => accounts.some(a => state(a, now(), model).kind === 'cooling' || !model && paused(a, now()).length);
  const section = (...body) => h('section', { class: 'live' }, ...body);

  /** In the details of a provider. */
  function provider(n) {
    if (!data) return null;
    if (n.type !== 'login') return section(h('h3', {}, s().title), hint(s().loginsOnly));
    const accounts = of(n.channel);
    return section(header(),
      accounts.length ? h('ul', {}, accounts.map(a => accountView(a))) : hint(s().noAccount),
      cooling(accounts) && hint(s().coolingHint));
  }

  /** In the details of a model: which of its accounts can serve it now. */
  function model(n) {
    if (!data) return null;
    const logins = n.providers.filter(l => l.startsWith('login:')).map(l => l.slice(6));
    if (!logins.length) return n.providers.length ? section(h('h3', {}, s().title), hint(s().loginsOnly)) : null;
    const accounts = logins.flatMap(of);
    return section(header(),
      accounts.length ? h('ul', {}, accounts.map(a => accountView(a, n.name))) : hint(s().noAccount),
      logins.length < n.providers.length && hint(s().loginsOnly),
      cooling(accounts, n.name) && hint(s().coolingHint));
  }

  /** In the overview: every kind of login, whether or not a router uses it. */
  function overview(nodes = new Map(), open) {
    if (!data) return null;
    const channels = [...new Set(data.accounts.map(a => a.provider))].filter(Boolean).sort();
    return section(header(),
      channels.length ? h('ul', {}, channels.map(c => h('li', { 'data-channel': c },
        nodes.has(`p:login:${c}`) ? h('button', { type: 'button', class: 'link', 'data-key': `live:${c}`, onclick: () => open(`p:login:${c}`) }, c) : h('strong', {}, c),
        summaryLines(of(c)).map(([kind, text]) => line(kind, text))))) : hint(s().noLogins));
  }

  function take(listing) {
    data = read(listing);
    skew = data.at - Date.now();
  }

  $('logout').addEventListener('click', () => { data = null; });

  return { read, state, summary, outdated, take, card, cardText, when, provider, model, overview };
})();
