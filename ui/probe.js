'use strict';
/* The Test button: one short chat request per click, to this same proxy, with its first
   client key, read from the saved config. Nothing is stored, staged or saved, and nothing
   an upstream writes is shown: only the status, a fixed category and the time. */

Object.assign(T.en, {
  probe: 'Test', probeMenu: 'Test…', probeSend: 'Send test', probeSending: 'Sending…', probeClose: 'Close',
  probeTitle: n => `Test ${n}`,
  probeRouter: n => `Calls ${n} by name. The proxy picks the member and may answer through another member or a backup, so success does not mean every member works.`,
  probeMember: n => `Calls ${n} by name. The proxy chooses which account or provider serves that name, so success does not prove that this exact connection works.`,
  probeNested: n => `Calls ${n} by name. It is a router, so the proxy picks one of its members and may answer through a backup: success does not prove that every member, or this exact connection, works.`,
  probeShadowed: n => `A provider also offers a model called ${n}, so that provider may be the one that answers.`,
  probeCost: n => `Sends one short request and asks for at most ${n} output tokens; some providers ignore that. It uses quota.`,
  probeAlias: 'If the login alias hides this original name, the proxy answers that it does not know it.',
  probeOff: r => `It is switched off in ${r}. Testing does not switch it on.`,
  probeRouterOff: 'This router is switched off. Testing does not switch it on.',
  probePending: 'You have unapplied changes. This tests the saved config, without them.',
  probeUnsaved: n => `${n} is not in the saved config yet. Apply your changes, then test it.`,
  probeUpstream: (n, r) => `${n} is the provider’s own name for this model, so this member cannot be tested on its own. Test ${r} instead.`,
  probeNotSent: '✕ Not sent',
  probeStale: 'The config changed since this page read it. Reload, then test.',
  probeNoRead: why => `The config could not be checked: ${why}`,
  probeLoop: 'This leads into a loop: one test would flood the proxy with calls to itself. Break the loop first.',
  probeOk: time => `✓ Success · ${time}`,
  probeFail: time => `✕ Failed · ${time}`,
  probeNoKey: 'This proxy has no client API key (access.api-keys), so no test can be sent.',
  probeSlow: s => `No answer within ${s} s.`,
  probeLost: 'The request did not get through: network error, or a redirect, which is refused.',
  probeUnread: 'This page cannot read the client key from the way access.api-keys is written, so no test can be sent.',
  probeCat: {
    model: 'the proxy does not know this model name', chat: 'the reply is not a chat answer', request: 'request refused',
    auth: 'authentication refused', denied: 'access denied', missing: 'not found', timeout: 'timed out',
    limit: 'rate limit or quota', server: 'proxy or provider error', other: 'unexpected status',
  },
});
Object.assign(T.es, {
  probe: 'Probar', probeMenu: 'Probar…', probeSend: 'Enviar prueba', probeSending: 'Enviando…', probeClose: 'Cerrar',
  probeTitle: n => `Probar ${n}`,
  probeRouter: n => `Llama a ${n} por su nombre. El proxy elige el miembro y puede responder con otro miembro o con uno de reserva: que funcione no significa que todos los miembros funcionen.`,
  probeMember: n => `Llama a ${n} por su nombre. El proxy elige qué cuenta o proveedor sirve ese nombre: que funcione no demuestra que funcione esta conexión en concreto.`,
  probeNested: n => `Llama a ${n} por su nombre. Es un router: el proxy elige uno de sus miembros y puede responder con uno de reserva. Que funcione no demuestra que funcionen todos, ni esta conexión en concreto.`,
  probeShadowed: n => `Un proveedor ofrece además un modelo llamado ${n}, así que puede ser ese proveedor el que responda.`,
  probeCost: n => `Envía una petición corta y pide como mucho ${n} tokens de salida; algunos proveedores no hacen caso. Consume cuota.`,
  probeAlias: 'Si el alias de cuenta oculta este nombre original, el proxy responderá que no lo conoce.',
  probeOff: r => `Está desactivado en ${r}. Probarlo no lo activa.`,
  probeRouterOff: 'Este router está desactivado. Probarlo no lo activa.',
  probePending: 'Tienes cambios sin aplicar. Se prueba la configuración guardada, sin ellos.',
  probeUnsaved: n => `${n} todavía no está en la configuración guardada. Aplica los cambios y pruébalo después.`,
  probeUpstream: (n, r) => `${n} es el nombre que usa el proveedor para este modelo, así que este miembro no se puede probar por separado. Prueba ${r}.`,
  probeNotSent: '✕ No se ha enviado',
  probeStale: 'La configuración ha cambiado desde que la leyó esta página. Recarga y vuelve a probar.',
  probeNoRead: why => `No se ha podido comprobar la configuración: ${why}`,
  probeLoop: 'Esto lleva a un bucle: una sola prueba inundaría el proxy de llamadas a sí mismo. Rompe antes el bucle.',
  probeOk: time => `✓ Correcto · ${time}`,
  probeFail: time => `✕ Ha fallado · ${time}`,
  probeNoKey: 'Este proxy no tiene ninguna clave de cliente (access.api-keys), así que no se puede enviar la prueba.',
  probeSlow: s => `Sin respuesta en ${s} s.`,
  probeLost: 'La petición no ha llegado: error de red, o una redirección, que se rechaza.',
  probeUnread: 'Esta página no sabe leer la clave de cliente tal como está escrito access.api-keys, así que no se puede enviar la prueba.',
  probeCat: {
    model: 'el proxy no conoce ese nombre de modelo', chat: 'la respuesta no es la de un chat', request: 'petición rechazada',
    auth: 'autenticación rechazada', denied: 'acceso denegado', missing: 'no encontrado', timeout: 'tiempo agotado',
    limit: 'límite de uso o cuota', server: 'error del proxy o del proveedor', other: 'estado inesperado',
  },
});

const PROBE = { timeout: 30000, tokens: 16 };
/** Tests on their way, by saved config and name called: never two at once for one. */
const probing = new Map();

const elapsed = ms => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toLocaleString(lang, { maximumFractionDigits: 1 })} s`);

/** A one-line YAML scalar; `null` when it is not one this can be sure of. */
function yamlScalar(text) {
  const quoted = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*')\s*(?:#.*)?$/.exec(text);
  if (quoted) {
    const word = quoted[1];
    if (word[0] === "'") return word.slice(1, -1).replaceAll("''", "'");
    try { return JSON.parse(word); } catch { return null; }
  }
  const plain = text.replace(/(^|\s)#.*$/, '').trim();
  if (/^(~|null|Null|NULL)?$/.test(plain)) return '';
  // Anchors, aliases, tags, blocks, collections and unfinished quotes are not for guessing.
  return /^["'[\]{}&*!|>%@`,]|^[-?:](\s|$)|:(\s|$)/.test(plain) ? null : plain;
}

/** The first client key of a config: '' when it has none, `null` when `access.api-keys`
    is written in a way this cannot read for certain. */
function clientKey(yaml) {
  const lines = yaml.split(/\r?\n/).filter(l => !/^\s*(#.*)?$/.test(l) && l !== '---');
  const depth = l => l.length - l.trimStart().length;
  // What follows `name:` on a line, the name quoted or not; `null` if it is another line.
  const after = (l, name) => {
    const found = new RegExp(`^(${name}|"${name}"|'${name}')[ \t]*:([ \t]|$)`).exec(l.trimStart());
    return found && l.trimStart().slice(found[0].length).trim();
  };
  const bare = rest => rest.replace(/(^|\s)#.*$/, '').trim();
  if (lines.length && (depth(lines[0]) || /^[[{]/.test(lines[0]))) return null;
  let at = lines.findIndex(l => !depth(l) && after(l, 'access') !== null);
  if (at < 0) return '';
  const access = bare(after(lines[at], 'access'));
  if (access) return /^(~|null|\{\})$/.test(access) ? '' : null;
  const inside = depth(lines[at + 1] || '');
  if (!inside) return '';
  for (at += 1; at < lines.length && depth(lines[at]) >= inside; at++) {
    if (depth(lines[at]) === inside && after(lines[at], 'api-keys') !== null) break;
    if (/^\s*<<\s*:/.test(lines[at])) return null;
  }
  if (at >= lines.length || depth(lines[at]) < inside) return '';
  const rest = bare(after(lines[at], 'api-keys'));
  if (rest.startsWith('[')) {
    let list = after(lines[at], 'api-keys').slice(1).trim();
    while (!list.startsWith(']')) {
      const item = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^,[\]{}"'#]+)\s*([,\]])\s*/.exec(list);
      const value = item && yamlScalar(item[1].trim());
      if (value === null) return null;
      if (value) return value;
      list = item[2] === ']' ? ']' : list.slice(item[0].length);
    }
    return '';
  }
  if (rest) return /^(~|null)$/.test(rest) ? '' : null;
  const dash = l => /^\s*-(\s|$)/.test(l);
  const items = depth(lines[at + 1] || '');
  for (at += 1; at < lines.length && depth(lines[at]) === items && items >= inside && dash(lines[at]); at++) {
    const value = yamlScalar(lines[at].trimStart().slice(1).trim());
    // A line indented further would be more of this same value.
    if (value === null || depth(lines[at + 1] || '') > items) return null;
    if (value) return value;
  }
  // Something is there, but not a list of the expected shape.
  return depth(lines[at] || '') > inside ? null : '';
}

/** Our own words for a status; nothing from the reply except the one code it names. */
function category(status, code) {
  const kind = code === 'model_not_found' ? 'model'
    : status < 300 ? 'chat'
      : { 400: 'request', 401: 'auth', 403: 'denied', 404: 'missing', 408: 'timeout', 429: 'limit' }[status]
        || (status >= 500 ? 'server' : 'other');
  return `HTTP ${status} · ${T[lang].probeCat[kind]}`;
}

/** Ask this proxy for one tiny answer from `model`. Never rejects. */
async function probeOnce(model) {
  const signal = AbortSignal.timeout(PROBE.timeout);
  const slow = () => T[lang].probeSlow(Math.round(PROBE.timeout / 1000));
  const notSent = detail => ({ ok: false, head: t('probeNotSent'), detail });
  try {
    // What the dialog says, loops included, holds only for the config this page read.
    const saved = await call(YAML_URL, { signal, redirect: 'error' });
    if (saved.headers.get('etag') !== loaded?.etag) return notSent(t('probeStale'));
  } catch (e) {
    return notSent(T[lang].probeNoRead(e.status ? category(e.status) : e.name === 'TimeoutError' ? slow() : t('probeLost')));
  }
  // Held only for this request.
  const signer = clientKey(loaded.yaml);
  if (!signer) return notSent(t(signer === '' ? 'probeNoKey' : 'probeUnread'));
  const started = performance.now();
  const failed = detail => ({ ok: false, head: T[lang].probeFail(elapsed(performance.now() - started)), detail });
  try {
    // A path, so the key can only go to the proxy this page came from.
    const res = await fetch('/v1/chat/completions', {
      method: 'POST',
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal,
      headers: { Authorization: `Bearer ${signer}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Reply with OK.' }], max_tokens: PROBE.tokens, stream: false }),
    });
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch { /* not JSON */ }
    if (res.ok && Array.isArray(body?.choices) && body.choices.length) {
      return { ok: true, head: T[lang].probeOk(elapsed(performance.now() - started)), detail: '' };
    }
    return failed(category(res.status, body?.error?.code));
  } catch (e) {
    return failed(e.name === 'TimeoutError' ? slow() : t('probeLost'));
  }
}

const probeId = model => `${loaded.etag}\n${model}`;

function sendProbe(model) {
  const id = probeId(model);
  if (!probing.has(id)) probing.set(id, probeOnce(model).finally(() => probing.delete(id)));
  return probing.get(id);
}

/** Does the saved router, or anything it calls, come back to itself? */
function leadsIntoLoop(name, routers, seen = new Set()) {
  const router = routers.get(lower(name));
  if (!router || seen.has(lower(name))) return false;
  seen.add(lower(name));
  return router.in_cycle || router.members.some(m => m.router && m.enabled && leadsIntoLoop(m.name, routers, seen));
}

/** What to call and what to say about it, going by the saved config, never the staged one. */
function probeTarget(router, member) {
  const name = member ? member.name : router;
  const routers = new Map(loaded.base.routers.map(r => [lower(r.name), r]));
  const saved = routers.get(lower(router));
  // A staged backup order moves a member to another list; its name is what gets called.
  const copies = member ? saved?.members.filter(m => m.name === member.name) || [] : [];
  const entry = copies.find(m => listId(m.list) === listId(member.list)) || copies.find(m => m.enabled) || copies[0];
  if (!saved || saved.name !== router || member && !entry) return { name, blocked: T[lang].probeUnsaved(member ? `${router} → ${name}` : router) };
  // Another provider's model goes by its own name; the proxy may not offer it under that one.
  if (member && entry.list.kind === 'compat' && !loaded.base.groups[entry.list.group].points_here
    && !loaded.base.available.some(a => lower(a.name) === lower(name))) return { name, blocked: T[lang].probeUpstream(name, router) };
  if (leadsIntoLoop(name, routers)) return { name, blocked: t('probeLoop') };
  // The router called by this name, whether from its own button or from a member row.
  const called = routers.get(lower(name));
  const notes = [
    T[lang][!member ? 'probeRouter' : called ? 'probeNested' : 'probeMember'](name),
    called && loaded.base.warnings.some(w => w.code === 'shadows-model' && w.router === called.name) && T[lang].probeShadowed(name),
    called && !called.enabled && t('probeRouterOff'),
    member && !entry.enabled && T[lang].probeOff(router),
    member && entry.list.kind === 'oauth' && t('probeAlias'),
  ];
  return { name, notes: notes.filter(Boolean) };
}

function openProbe(router, member) {
  // Half way through a read, what is on screen and what is saved do not match.
  if (busy) return;
  const target = probeTarget(router, member);
  const signer = clientKey(loaded.yaml);
  if (!signer) target.blocked ||= t(signer === '' ? 'probeNoKey' : 'probeUnread');
  const d = $('dialog');
  if (d.open) d.close();
  // Left over from whatever used the dialog before.
  d.oninput = d.onchange = d.onclick = d.onkeyup = d.onkeydown = d.oncancel = null;

  const result = h('p', { id: 'probe-result', role: 'status', 'data-state': 'idle' });
  const send = !target.blocked && h('button', { type: 'button', class: 'primary', id: 'probe-send', onclick: () => follow(sendProbe(target.name)) }, t('probeSend'));
  function follow(outcome) {
    send.disabled = true;
    send.textContent = t('probeSending');
    result.dataset.state = 'running';
    result.replaceChildren(t('probeSending'));
    outcome.then(({ ok, head, detail }) => {
      send.disabled = false;
      send.textContent = t('probeSend');
      result.dataset.state = ok ? 'ok' : 'fail';
      result.replaceChildren(h('strong', {}, head), detail ? h('span', {}, detail) : '');
    });
  }
  d.replaceChildren(
    h('h2', {}, T[lang].probeTitle(member ? `${router} → ${target.name}` : router)),
    ...(target.blocked ? [h('p', { class: 'alert' }, target.blocked)] : [
      ...target.notes.map(note => h('p', {}, note)),
      ops.length ? h('p', { class: 'alert' }, t('probePending')) : '',
      h('p', { class: 'hint' }, T[lang].probeCost(PROBE.tokens)),
      result,
    ]),
    h('div', { class: 'actions' }, send || '', h('button', { type: 'button', id: 'probe-close', onclick: () => d.close() }, t('probeClose'))),
  );
  if (send && probing.has(probeId(target.name))) follow(probing.get(probeId(target.name)));
  d.showModal();
}

/** The button on a router, or with `member` on one of its members. */
const probeButton = (router, member, props = {}) => h('button', {
  type: 'button', ...props, class: `${props.class || ''} ${member ? 'act-member-test' : 'act-test'}`.trim(),
  'aria-label': `${t('probe')}: ${member ? `${router} → ${member.name}` : router}`,
  onclick: () => openProbe(router, member),
}, t('probe'));

/** The same, as an entry of a `⋯` menu. */
const probeAction = (router, member) => ({ id: 'test', label: t('probeMenu'), run: () => openProbe(router, member) });
