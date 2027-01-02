'use strict';
/** Group and router names, quoted so that they do not read as words of the sentence. */
const quotedNames = (locale, names) => new Intl.ListFormat(locale).format(names.map(n => (locale === 'es' ? `«${n}»` : `“${n}”`)));
const T = {
  en: {
    lang: 'Español', theme: 'Light / dark', reload: 'Reload', logout: 'Forget key',
    key: 'Management key', remember: 'Keep it in this tab (sessionStorage)', connect: 'Connect',
    keyHint: 'The key is only sent to this proxy. It is never stored on disk.',
    routers: 'Routers', noRouters: 'No routers yet. Create one with “New router”.',
    groups: 'Provider groups (OpenAI-compatible)', noGroups: 'No groups yet.',
    routing: 'Proxy routing settings (read-only here)',
    routingHint: 'Members stored in the same list take turns, whatever the strategy. There is no per-member weight. To say which member goes first and which is only a backup, use “Backup order” on the router.',
    strategy: 'Strategy', affinity: 'Session affinity', yes: 'on', no: 'off',
    newWarnings: 'These changes add warnings:', warnings: 'Warnings', noWarnings: 'No problems found.',
    newRouter: 'New router', addMember: 'Add member', members: 'members', name: 'Name', where: 'Stored in', model: 'Model', add: 'Add', create: 'Create',
    rename: 'Rename', remove: 'Remove', replace: 'Replace', replaceMore: 'Replace…', emptyRouter: 'empty · cannot answer', defineIt: 'Add members to it', del: 'Delete', enable: 'Enable', disable: 'Disable', cancel: 'Cancel', ok: 'OK',
    group: 'group', login: 'login alias', priority: 'Priority', set: 'Set', disabledGroup: 'disabled', pointsHere: 'calls this proxy', external: 'upstream',
    advanced: 'Advanced', priorityMatters: 'Priority only matters with two or more groups.', stops: n => `Disabling this group switches off: ${n}.`, stopsNothing: 'Disabling this group switches off no router.',
    priorityHint: 'Higher priority groups are tried first. Two groups that call this proxy and use the same router name give a fallback order.',
    newGroup: 'Create routing group', baseUrl: 'Address of this proxy (/v1)',
    groupHint: 'A routing group is an OpenAI-compatible provider that points back at this proxy. Its first client API key is copied into the group, because the proxy has to authenticate to itself.',
    needGroup: 'To combine models from different providers you need a routing group first.',
    loginHint: 'A login alias accepts one model per name and login; only models of that login can be used.',
    pending: n => (n === 1 ? '1 staged change' : `${n} staged changes`), review: 'Review and apply', discard: 'Discard', undo: 'Undo last apply',
    diffTitle: 'Changes to the config', apply: 'Apply', restore: 'Restore', hidden: 'Secrets are hidden (•••).',
    conflict: 'The config changed since it was loaded. Nothing was saved. It has been reloaded; make your changes again.',
    saved: 'Saved. The proxy reloaded the config.',
    savedDiffers: 'Saved, but the proxy stored the file differently than previewed. Check it, or undo.',
    coolingForget: (g, button) => `The proxy skips things that failed recently. So that your change takes effect now, ${button} saves twice: the first save briefly turns off the failure pause in the ${g.length > 1 ? 'groups' : 'group'} ${quotedNames('en', g)} (disable-cooling: true), so the proxy forgets recent failures there. The second save turns the pause back on.`,
    coolingOthers: (r, g) => `${r.length > 1 ? 'Other routers' : 'Another router'} in ${g.length > 1 ? 'those groups' : 'that group'} ${r.length > 1 ? 'lose their' : 'loses its'} pauses there too: ${quotedNames('en', r)}.`,
    coolingRetry: 'If a member is still broken, the proxy tries it once and then skips it again.',
    coolingCannot: g => `The proxy may keep skipping a model you put where another one failed: for about a minute, or much longer after a refused account. Router Studio cannot prevent this in the ${g.length > 1 ? 'groups' : 'group'} ${quotedNames('en', g)}. ${g.length > 1 ? 'Each of those groups' : 'That group'} has no name, shares its name with a provider, or is written in a way Router Studio cannot edit (on one line, for example).`,
    coolingLeft: (g, undo) => `Your change was saved, but the second save failed: disable-cooling: true is still in the ${g.length > 1 ? 'groups' : 'group'} ${quotedNames('en', g)}, so failing members are not paused there. Delete that line ${g.length > 1 ? 'from each of those groups' : 'from the group'} in the config file (if it said disable-cooling: false before, put that back)${undo ? `, or press “${undo}” to take the whole change back` : ''}.`,
    undone: 'The previous config is back.', nothing: 'Nothing to change.',
    migrate: 'Your config file uses an older layout. Saving from here rewrites it in the current (v8) layout, as the proxy’s own editor does.',
    badKey: 'The management key was rejected.', failed: 'Request failed', chooseFirst: 'Choose a name and a model first.',
    alsoRefs: n => `Also remove it from the ${n} router(s) that use it`,
    delTitle: n => `Delete router “${n}”?`, renameTitle: n => `Rename “${n}”`,
    renameHint: 'Clients that ask for the old name stop working. Routers that use it are updated.',
    st: { ok: 'ready', router: 'router', upstream: 'upstream model', unavailable: 'no provider offers it', 'provider-disabled': 'provider disabled', disabled: 'disabled', ignored: 'ignored by the proxy', 'cannot-answer': 'cannot answer' },
    why: { empty: 'there is no model behind it', 'router-off': 'that router is switched off', 'provider-off': 'its accounts or providers are disabled', 'no-provider': 'no provider offers its models', loop: 'it only loops back to itself', mixed: 'its members are unavailable for different reasons' },
    routerOff: 'disabled', cycleBadge: 'cycle', usable: (n, of) => `${n} of ${of} usable`,
    w: {
      cycle: r => `${r}: calls itself through other routers (loop). One request can flood the proxy with calls to itself.`,
      'router-disabled': r => `${r}: disabled.`,
      'no-usable': r => `${r}: no member can work.`,
      'go-drops': (r, c) => `${r}: nothing is switched on for the ${c} login, so this proxy (Go CLIProxyAPI) deletes what is parked there the next time it saves its own config, for example from its control panel.`,
      empty: r => `${r}: empty, so requests for it fail until you add a member. A comment in the config keeps its name.`,
      single: r => `${r}: only one usable member, so there is nothing to rotate to.`,
      unavailable: (r, m) => `${r} → ${m}: no enabled provider offers this model.`,
      'provider-disabled': (r, m) => `${r} → ${m}: its provider or group is disabled.`,
      disabled: (r, m) => `${r} → ${m}: disabled.`,
      'cannot-answer': (r, m) => `${r} → ${m}: this router cannot answer.`,
      ignored: (r, m) => `${r} → ${m}: the login already uses this name for another model; the proxy ignores this entry.`,
      'shadows-model': r => `${r}: a provider also serves a model with this name; requests are shared with it.`,
      'self-key': r => `Group ${r}: it calls this proxy without one of the proxy’s client API keys.`,
    },
  },
  es: {
    lang: 'English', theme: 'Claro / oscuro', reload: 'Recargar', logout: 'Olvidar clave',
    key: 'Clave de gestión', remember: 'Recordarla en esta pestaña (sessionStorage)', connect: 'Conectar',
    keyHint: 'La clave solo se envía a este proxy. Nunca se guarda en disco.',
    routers: 'Routers', noRouters: 'Aún no hay routers. Crea uno con «Nuevo router».',
    groups: 'Grupos de proveedor (compatibles con OpenAI)', noGroups: 'Aún no hay grupos.',
    routing: 'Ajustes de enrutado del proxy (aquí solo lectura)',
    routingHint: 'Los miembros guardados en la misma lista se turnan, sea cual sea la estrategia. No existe peso por miembro. Para decir qué miembro va primero y cuál es solo un respaldo, usa «Orden de respaldo» en el router.',
    strategy: 'Estrategia', affinity: 'Afinidad de sesión', yes: 'activada', no: 'desactivada',
    newWarnings: 'Estos cambios añaden avisos:', warnings: 'Avisos', noWarnings: 'No se han encontrado problemas.',
    newRouter: 'Nuevo router', addMember: 'Añadir miembro', members: 'miembros', name: 'Nombre', where: 'Se guarda en', model: 'Modelo', add: 'Añadir', create: 'Crear',
    rename: 'Renombrar', remove: 'Quitar', replace: 'Sustituir', replaceMore: 'Sustituir…', emptyRouter: 'vacío · no puede responder', defineIt: 'Añadirle miembros', del: 'Borrar', enable: 'Activar', disable: 'Desactivar', cancel: 'Cancelar', ok: 'Aceptar',
    group: 'grupo', login: 'alias de cuenta', priority: 'Prioridad', set: 'Fijar', disabledGroup: 'desactivado', pointsHere: 'llama a este proxy', external: 'externo',
    advanced: 'Avanzado', priorityMatters: 'La prioridad solo importa con dos o más grupos.', stops: n => `Desactivar este grupo apaga: ${n}.`, stopsNothing: 'Desactivar este grupo no apaga ningún router.',
    priorityHint: 'Los grupos con más prioridad se prueban primero. Dos grupos que llaman a este proxy y usan el mismo nombre de router dan un orden de reserva.',
    newGroup: 'Crear grupo de enrutado', baseUrl: 'Dirección de este proxy (/v1)',
    groupHint: 'Un grupo de enrutado es un proveedor compatible con OpenAI que apunta a este mismo proxy. Se copia en él la primera clave de cliente, porque el proxy tiene que autenticarse consigo mismo.',
    needGroup: 'Para combinar modelos de proveedores distintos hace falta primero un grupo de enrutado.',
    loginHint: 'Un alias de cuenta admite un solo modelo por nombre y cuenta; solo valen modelos de esa cuenta.',
    pending: n => (n === 1 ? '1 cambio pendiente' : `${n} cambios pendientes`), review: 'Revisar y aplicar', discard: 'Descartar', undo: 'Deshacer lo aplicado',
    diffTitle: 'Cambios en la configuración', apply: 'Aplicar', restore: 'Restaurar', hidden: 'Los secretos se ocultan (•••).',
    conflict: 'La configuración ha cambiado desde que se cargó. No se ha guardado nada. Se ha recargado; repite tus cambios.',
    saved: 'Guardado. El proxy ha recargado la configuración.',
    savedDiffers: 'Guardado, pero el proxy escribió el fichero de forma distinta a la vista previa. Revísalo o deshaz.',
    coolingForget: (g, button) => `El proxy se salta lo que ha fallado hace poco. Para que tu cambio funcione ya, «${button}» guarda dos veces: la primera desactiva un momento la pausa por fallos en ${g.length > 1 ? 'los grupos' : 'el grupo'} ${quotedNames('es', g)} (disable-cooling: true), y así el proxy olvida los fallos recientes que había ahí. La segunda vuelve a activar la pausa.`,
    coolingOthers: (r, g) => `${r.length > 1 ? 'Otros routers' : 'Otro router'} de ${g.length > 1 ? 'esos grupos' : 'ese grupo'} también ${r.length > 1 ? 'pierden' : 'pierde'} ahí sus pausas: ${quotedNames('es', r)}.`,
    coolingRetry: 'Si un miembro sigue fallando, el proxy lo prueba una vez y se lo vuelve a saltar.',
    coolingCannot: g => `El proxy puede seguir saltándose un modelo que pongas donde otro falló: cerca de un minuto, o mucho más tras una cuenta rechazada. Router Studio no puede evitarlo en ${g.length > 1 ? 'los grupos' : 'el grupo'} ${quotedNames('es', g)}. ${g.length > 1 ? 'Cada uno de esos grupos' : 'Ese grupo'} no tiene nombre, comparte el nombre con un proveedor o está escrito de una forma que Router Studio no puede editar (en una sola línea, por ejemplo).`,
    coolingLeft: (g, undo) => `Tu cambio se ha guardado, pero el segundo guardado falló: disable-cooling: true sigue en ${g.length > 1 ? 'los grupos' : 'el grupo'} ${quotedNames('es', g)}, así que ahí no se pausan los miembros que fallan. Borra esa línea ${g.length > 1 ? 'de cada uno de esos grupos' : 'del grupo'} en el fichero de configuración (si antes decía disable-cooling: false, vuelve a ponerlo)${undo ? `, o pulsa «${undo}» para retirar todo el cambio` : ''}.`,
    undone: 'Se ha recuperado la configuración anterior.', nothing: 'No hay nada que cambiar.',
    migrate: 'Tu fichero usa un formato antiguo. Al guardar desde aquí se reescribe en el formato actual (v8), como hace el editor del propio proxy.',
    badKey: 'La clave de gestión no es válida.', failed: 'La petición ha fallado', chooseFirst: 'Elige antes un nombre y un modelo.',
    alsoRefs: n => `Quitarlo también de los ${n} router(s) que lo usan`,
    delTitle: n => `¿Borrar el router «${n}»?`, renameTitle: n => `Renombrar «${n}»`,
    renameHint: 'Los clientes que pidan el nombre antiguo dejarán de funcionar. Los routers que lo usan se actualizan.',
    st: { ok: 'listo', router: 'router', upstream: 'modelo externo', unavailable: 'ningún proveedor lo ofrece', 'provider-disabled': 'proveedor desactivado', disabled: 'desactivado', ignored: 'el proxy lo ignora', 'cannot-answer': 'no puede responder' },
    why: { empty: 'no hay ningún modelo detrás', 'router-off': 'ese router está desactivado', 'provider-off': 'sus cuentas o proveedores están desactivados', 'no-provider': 'ningún proveedor ofrece sus modelos', loop: 'solo vuelve a sí mismo en bucle', mixed: 'sus miembros no están disponibles por motivos distintos' },
    routerOff: 'desactivado', cycleBadge: 'ciclo', usable: (n, of) => `${n} de ${of} ${n === 1 ? 'utilizable' : 'utilizables'}`,
    w: {
      cycle: r => `${r}: se llama a sí mismo a través de otros routers (bucle). Una sola petición puede inundar el proxy de llamadas a sí mismo.`,
      'router-disabled': r => `${r}: desactivado.`,
      'no-usable': r => `${r}: ningún miembro puede funcionar.`,
      'go-drops': (r, c) => `${r}: no hay nada activo en la cuenta ${c}, así que este proxy (CLIProxyAPI en Go) borra lo que hay aparcado ahí la próxima vez que guarde su configuración, por ejemplo desde su panel.`,
      empty: r => `${r}: vacío, así que las peticiones fallan hasta que le añadas un miembro. Un comentario en la configuración conserva su nombre.`,
      single: r => `${r}: solo un miembro utilizable, así que no hay con quién rotar.`,
      unavailable: (r, m) => `${r} → ${m}: ningún proveedor activo ofrece este modelo.`,
      'provider-disabled': (r, m) => `${r} → ${m}: su proveedor o grupo está desactivado.`,
      disabled: (r, m) => `${r} → ${m}: desactivado.`,
      'cannot-answer': (r, m) => `${r} → ${m}: este router no puede responder.`,
      ignored: (r, m) => `${r} → ${m}: la cuenta ya usa este nombre para otro modelo; el proxy ignora esta entrada.`,
      'shadows-model': r => `${r}: un proveedor ofrece también un modelo con este nombre; las peticiones se reparten con él.`,
      'self-key': r => `Grupo ${r}: llama a este proxy sin ninguna de sus claves de cliente.`,
    },
  },
};

/** Spanish text for the editor's refusals. */
const ERRORES = [
  [/names must be.*/, 'los nombres no pueden estar vacíos ni tener espacios al principio o al final'],
  [/(\S+) is already a member of (\S+)/, '$1 ya es miembro de $2'],
  [/(\S+) is a disabled member of (\S+); enable it instead/, '$1 ya está en $2, desactivado; actívalo'],
  [/a login channel honours only one model per alias.*/, 'una cuenta solo admite un modelo por alias; quita o desactiva el otro antes'],
  [/a login alias cannot point at its own name/, 'un alias de cuenta no puede apuntar a su propio nombre'],
  [/a provider group called (.+) already exists/, 'ya existe un grupo de proveedor llamado $1'],
  [/(\S+) already exists/, '$1 ya existe'],
  [/.*(anchors|inline|by hand|edited by hand).*/, 'esa parte del fichero usa una forma de YAML que hay que editar a mano'],
  [/this change touches the comments at the very end.*/, 'el cambio afecta a los comentarios del final del fichero, que esta versión del proxy no guarda bien; edítalo a mano'],
  [/change (\d+)/, 'cambio $1'],
];
const localize = text => (lang === 'es' ? ERRORES.reduce((out, [from, to]) => out.replace(from, to), text) : text);

const MGMT = '/v0/management';
const YAML_URL = '/v8/management/config.yaml';
const store = {
  get: (s, k) => { try { return s.getItem(k); } catch { return null; } },
  set: (s, k, v) => { try { v === null ? s.removeItem(k) : s.setItem(k, v); } catch { /* private mode */ } },
};
let lang = store.get(localStorage, 'rs-lang') || (navigator.language.startsWith('es') ? 'es' : 'en');
let key = store.get(sessionStorage, 'rs-key') || '';
/** Loaded config; secrets live only in this memory. */
let loaded = null;
let inventory = { files: [], catalogs: {} };
let ops = [];
let preview = null;
let undo = null;
let message = null;
let busy = false;
let tab = store.get(localStorage, 'rs-view') === 'list' ? 'list' : 'graph';
const open = new Set();

const $ = id => document.getElementById(id);
const t = k => T[lang][k];

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== false) el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false));
  return el;
}

class Failure extends Error {
  constructor(status, text) { super(text); this.status = status; }
}

async function call(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    cache: 'no-store',
    credentials: 'omit',
    headers: { Authorization: `Bearer ${key}`, ...options.headers },
  });
  if (!res.ok) {
    let detail = '';
    try { const j = await res.json(); detail = j.message || j.error?.message || j.error || ''; } catch { /* not JSON */ }
    throw new Failure(res.status, `${res.status} ${detail}`);
  }
  return res;
}
const getJson = async path => (await call(path)).json();

async function loadInventory(channels) {
  const files = [];
  const listing = await getJson(`${MGMT}/auth-files`);
  Live.take(listing);
  for (const f of listing.files || []) {
    let models = [];
    try {
      models = ((await getJson(`${MGMT}/auth-files/models?name=${encodeURIComponent(f.name)}`)).models || []).map(m => m.id);
    } catch (e) { if (e.status === 401) throw e; }
    files.push({ provider: f.provider || f.type || '', disabled: !!f.disabled, priority: Number(f.priority) || 0, models });
  }
  const catalogs = {};
  for (const c of new Set([...channels, ...files.map(f => f.provider)])) {
    if (!c || c === 'openai-compatibility') continue;
    try {
      catalogs[c] = ((await getJson(`${MGMT}/model-definitions/${encodeURIComponent(c)}`)).models || []).map(m => m.id);
    } catch (e) { if (e.status === 401) throw e; }
  }
  inventory = { files, catalogs };
}

async function fetchConfig() {
  const res = await call(YAML_URL);
  const yaml = await res.text();
  const etag = res.headers.get('etag');
  const version = res.headers.get('x-cpa-version') || '';
  const disk = await (await call(`${MGMT}/config.yaml`)).text();
  return { yaml, etag, version, disk };
}

async function askPreview(extra) {
  const res = await call(`${MGMT}/router-studio/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      yaml: loaded.yaml, disk: loaded.disk, host_version: loaded.version, inventory,
      origin: { host: location.hostname, port: location.port || (location.protocol === 'https:' ? '443' : '80') },
      ops, ...extra,
    }),
  });
  return res.json();
}

/** Read the config and analyse it. A failure part way keeps what was on screen. */
async function load() {
  const previous = { loaded, ops, inventory };
  try {
    loaded = await fetchConfig();
    ops = [];
    inventory = { files: [], catalogs: {} };
    const first = await askPreview();
    const families = ['claude', 'codex', 'gemini', 'xai'].filter(f => loaded.yaml.includes(`${f}:`));
    await loadInventory([...first.view.channels, ...families]);
    preview = await askPreview();
  } catch (e) {
    ({ loaded, ops, inventory } = previous);
    throw e;
  }
  loaded.base = preview.view;
  loaded.warnings = preview.view.warnings.map(w => JSON.stringify(w));
}

function say(text, error = false) { message = text ? { text, error } : null; }

async function run(task) {
  if (busy) return;
  busy = true;
  document.body.setAttribute('aria-busy', 'true');
  try {
    await task();
  } catch (e) {
    if (e.status === 401 || e.status === 403) {
      key = ''; loaded = null; preview = null;
      store.set(sessionStorage, 'rs-key', null);
      say(() => t('badKey'), true);
    } else {
      say(() => `${t('failed')}: ${localize(e.message)}`, true);
    }
  }
  busy = false;
  document.body.removeAttribute('aria-busy');
  render();
}

/** Operations staged together with the one before them: one step to take back. */
const joined = new WeakSet();

/** Stage a change (one or several operations); dropped again if it cannot be made. */
function stage(change, note) {
  return run(async () => {
    say(null);
    const added = [change].flat();
    added.slice(1).forEach(op => joined.add(op));
    ops.push(...added);
    try {
      preview = await askPreview();
    } catch (e) {
      ops.length -= added.length;
      throw e;
    }
    if (note) say(note);
  });
}

function stepBack() {
  return run(async () => {
    say(null);
    while (joined.has(ops.pop()));
    preview = await askPreview();
  });
}

/** A member the proxy would call as a router: nested under it, even if it cannot answer. */
const nests = m => m.router && m.enabled && m.status !== 'provider-disabled';

/** `missing`, when given, says what is still needed; until then nothing can be confirmed. */
function dialog(title, body, confirmLabel, missing) {
  const d = $('dialog');
  if (d.open) d.close();
  return new Promise(resolve => {
    const done = value => { d.close(); resolve(value); };
    const confirm = h('button', { type: 'button', class: 'primary', id: 'confirm', onclick: () => done(true) }, confirmLabel);
    const note = missing && h('p', { class: 'hint', id: 'missing', role: 'status' });
    const check = missing && (() => {
      note.textContent = missing();
      confirm.disabled = !!note.textContent;
    });
    d.replaceChildren(
      h('h2', {}, title), ...body, ...(note ? [note] : []),
      h('div', { class: 'actions' }, confirm, h('button', { type: 'button', id: 'cancel', onclick: () => done(false) }, t('cancel'))),
    );
    // After the fields' own handlers, which run first.
    d.oninput = d.onchange = d.onclick = d.onkeyup = check || null;
    check?.();
    d.oncancel = () => resolve(false);
    d.onkeydown = e => {
      if (e.key === 'Enter' && !e.defaultPrevented && !e.target.form && e.target.matches('input:not([type="checkbox"]):not([type="search"]):not([type="number"])')) {
        e.preventDefault();
        if (!confirm.disabled) done(true);
      }
    };
    d.showModal();
    // A choice made before the dialog opened could not be scrolled to yet.
    d.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  });
}

function diffView(lines) {
  return [
    h('pre', { class: 'diff' }, lines.map(l => h('span', { class: l.tag === '+' ? 'add' : l.tag === '-' ? 'del' : l.tag === '@' ? 'gap' : '' }, l.tag === '@' ? '⋯' : `${l.tag} ${l.text}`))),
    h('p', { class: 'hint' }, t('hidden')),
  ];
}

/** Why a warning about something that cannot answer happens. */
function warningWhy(w) {
  if (w.code !== 'cannot-answer' && w.code !== 'no-usable') return '';
  const router = preview.view.routers.find(r => r.name === w.router);
  const reason = w.code === 'no-usable' ? router?.reason : router?.members.find(m => m.name === w.member && m.status === 'cannot-answer')?.reason;
  return reason ? ` ${T[lang].why[reason][0].toUpperCase()}${T[lang].why[reason].slice(1)}.` : '';
}
const warningList = (list, go) => h('ul', { class: 'warnings' }, list.map((w) => {
  const text = `${T[lang].w[w.code](w.router, w.member)}${warningWhy(w)}`;
  return h('li', { 'data-code': w.code }, go && w.code !== 'self-key' ? h('button', { type: 'button', class: 'link', onclick: () => go(w) }, text) : text);
}));
const trimEnd = s => s.replace(/\s+$/, '');
/** Same lines in the same order; indentation and blank lines are the host's business. */
const content = s => s.split('\n').map(l => l.trim()).filter(Boolean).join('\n');

/** The proxy applies a save in the background: time for one before the next. */
const SETTLE_MS = 1500;

/** What saving does about the failures the proxy remembers. */
function coolingNote({ cooling: { forget, others, cannot } }, button = t('apply')) {
  return [
    forget.length > 0 && h('p', { class: 'hint' }, [T[lang].coolingForget(forget, button),
      others.length > 0 && T[lang].coolingOthers(others, forget), t('coolingRetry')].filter(Boolean).join(' ')),
    cannot.length > 0 && h('p', { class: 'alert' }, T[lang].coolingCannot(cannot)),
  ].filter(Boolean);
}
const coolingSection = (next, button) => {
  const lines = coolingNote(next, button);
  return lines.length ? h('div', { id: 'cooling-note' }, lines) : '';
};

/** Upload `next`, but only over the exact version it was computed from. With `clear`,
    that goes first and `next` over it: see the plugin's `cooling`. */
async function save(next, done) {
  const put = (body, etag) => call(YAML_URL, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/yaml', 'If-Match': etag },
    body,
  });
  let res;
  let left = false;
  try {
    res = await put(next.clear || next.upload, loaded.etag);
  } catch (e) {
    if (e.status !== 412) throw e;
    await load();
    say(() => t('conflict'), true);
    return false;
  }
  // Saved: nothing is pending any more, even if reading it back fails.
  ops = [];
  if (next.clear) {
    // Leaving the page now would leave cooling switched off.
    const stay = e => e.preventDefault();
    addEventListener('beforeunload', stay);
    await new Promise(r => setTimeout(r, SETTLE_MS));
    try { res = await put(next.upload, res.headers.get('etag')); } catch { left = true; } finally { removeEventListener('beforeunload', stay); }
  }
  const before = loaded.yaml;
  const savedTag = res.headers.get('etag');
  await load();
  const exact = content(loaded.yaml) === content(next.yaml);
  undo = { yaml: before, etag: savedTag || loaded.etag };
  // Undo is only offered after an apply, and works only if nothing else was saved since.
  const undoable = done === 'saved' && loaded.etag === undo.etag;
  say(() => (left ? T[lang].coolingLeft(next.cooling.forget, undoable && t('undo')) : t(exact ? done : 'savedDiffers')), left || !exact);
  return true;
}

async function unchanged() {
  if ((await call(YAML_URL)).headers.get('etag') === loaded.etag) return true;
  await load();
  say(() => t('conflict'), true);
  render();
  return false;
}

function applyStaged() {
  return run(async () => {
    say(null);
    if (!await unchanged()) return;
    const next = await askPreview();
    if (!next.changed) { say(() => t('nothing')); ops = []; preview = next; return; }
    const legacy = trimEnd(loaded.disk) !== trimEnd(loaded.yaml);
    const added = next.view.warnings.filter(w => !loaded.warnings.includes(JSON.stringify(w)));
    const yes = await dialog(t('diffTitle'), [
      legacy ? h('p', {}, t('migrate')) : '',
      added.length ? h('div', { id: 'new-warnings' }, h('strong', {}, t('newWarnings')), warningList(added)) : '',
      ...orderReview(next.view),
      coolingSection(next),
      ...diffView(next.diff),
    ], t('apply'));
    if (yes) await save(next, 'saved');
  });
}

function undoLast() {
  return run(async () => {
    say(null);
    if (!await unchanged()) return;
    if (loaded.etag !== undo.etag) { undo = null; say(() => t('conflict'), true); return; }
    ops = [];
    const next = await askPreview({ restore: undo.yaml });
    if (await dialog(t('diffTitle'), [coolingSection(next, t('restore')), ...diffView(next.diff)], t('restore'))) {
      if (await save(next, 'undone')) undo = null;
    }
  });
}

const listKey = l => JSON.stringify(l);
const groupOf = list => preview.view.groups[list.group];
const listLabel = list => list.kind === 'oauth' ? `${t('login')}: ${list.channel}` : `${t('group')}: ${groupOf(list).name || '#' + (list.group + 1)}`;

/** Lists a new member can go to. */
function destinations() {
  const groups = preview.view.groups.filter(g => g.points_here && g.editable).map(g => ({ kind: 'compat', group: g.index }));
  return [...groups, ...preview.view.channels.map(channel => ({ kind: 'oauth', channel }))];
}

function choices(list, router = '') {
  if (list.kind === 'oauth') {
    const own = inventory.files.filter(f => f.provider === list.channel).flatMap(f => f.models);
    const routers = new Set(preview.view.routers.map(r => r.name));
    const names = inventory.catalogs[list.channel]?.length ? inventory.catalogs[list.channel] : own;
    return [...new Set(names)].filter(n => !routers.has(n)).sort().map(name => ({ name, label: name }));
  }
  return preview.view.available
    .filter(a => a.name !== router)
    .sort((a, b) => b.router - a.router || a.name.localeCompare(b.name))
    .map(a => ({ name: a.name, label: a.router ? `${a.name} (router)` : `${a.name} — ${a.sources.join(', ')}` }));
}

function memberForm(id, router, preferred) {
  const lists = destinations();
  if (!lists.length) return h('p', { class: 'hint' }, t('needGroup'));
  const where = h('select', { class: 'where' }, lists.map(l => h('option', { value: listKey(l) }, listLabel(l))));
  if (preferred && lists.some(l => listKey(l) === listKey(preferred))) where.value = listKey(preferred);
  const model = h('select', { class: 'model' });
  const hint = h('p', { class: 'hint' });
  const fill = () => {
    const list = JSON.parse(where.value);
    model.replaceChildren(...choices(list, router).map(c => h('option', { value: c.name }, c.label)));
    hint.textContent = list.kind === 'oauth' ? t('loginHint') : '';
  };
  where.addEventListener('change', fill);
  fill();
  const name = router ? null : h('input', { class: 'router-name', required: true, maxlength: 200 });
  return h('form', {
    class: 'form', id,
    onsubmit: async e => {
      e.preventDefault();
      const target = router || name.value.trim();
      if (!target || !model.value) { say(() => t('chooseFirst'), true); render(); return; }
      const change = { op: 'add_member', list: JSON.parse(where.value), router: target, model: model.value };
      const held = heldBy(target, change.model);
      if (held && listId(held.list) === listId(change.list)) return offerReplace(target, held, change.model);
      if (await loopAccepted(target, change.model)) stage(change);
    },
  },
  name && h('label', {}, t('name'), name),
  h('label', {}, t('where'), where),
  h('label', {}, t('model'), model),
  h('button', {}, router ? t('add') : t('create')),
  hint);
}

function references(name) {
  return preview.view.routers.filter(r => r.name !== name)
    .flatMap(r => r.members.filter(m => m.name === name && m.list.kind === 'compat' && preview.view.groups[m.list.group].points_here).map(m => ({ router: r.name, group: m.list.group })));
}

async function renameRouter(name) {
  const input = h('input', { id: 'rename-to', value: name, maxlength: 200 });
  if (await dialog(T[lang].renameTitle(name), [input, h('p', { class: 'hint' }, t('renameHint'))], t('ok'))) {
    const groups = [...new Set(references(name).map(r => r.group))];
    if (G.selected === `r:${lower(name)}`) G.selected = `r:${lower(input.value.trim())}`;
    stage({ op: 'rename_router', router: name, to: input.value.trim(), references: groups });
  }
}

async function deleteRouter(name) {
  const refs = references(name);
  const box = h('input', { type: 'checkbox', id: 'drop-refs', checked: true });
  const body = refs.length ? [h('label', {}, box, ' ', T[lang].alsoRefs(new Set(refs.map(r => r.router)).size))] : [];
  if (await dialog(T[lang].delTitle(name), body, t('del'))) {
    stage({ op: 'delete_router', router: name, drop_references: box.checked ? [...new Set(refs.map(r => r.group))] : [] });
  }
}

function badge(kind, text) { return h('span', { class: `badge ${kind}` }, text); }

function routerNode(router, path, byName, nested = false) {
  const levels = levelsOf(router);
  const backupLevel = m => levels.findIndex(level => level.includes(m));
  const id = [...path, router.name].join(' › ');
  const details = h('details', { class: 'router', 'data-router': router.name, open: open.has(id) });
  details.addEventListener('toggle', () => details.open ? open.add(id) : open.delete(id));
  details.append(h('summary', {},
    nested ? h('span', { class: 'muted' }, t('members')) : h('span', { class: 'name' }, router.name),
    badge(!router.enabled ? 'router-disabled' : router.usable ? 'router' : 'no-usable', !router.members.length ? t('emptyRouter') : router.enabled && !router.usable ? t('cannot') : T[lang].usable(router.usable, router.members.length)),
    !router.enabled && badge('router-disabled', t('routerOff')),
    router.in_cycle && badge('cycle', t('cycleBadge')),
    levels.length > 1 && badge('backup', T[lang].backups(levels.length - 1))));
  details.append(h('div', { class: 'row' },
    // Inside another router, the member row just above already tests this name.
    !nested && probeButton(router.name, null, { class: 'small' }),
    h('button', { class: 'small act-nested', onclick: () => newNested(router.name) }, t('nestedShort')),
    h('button', { class: 'small act-existing', onclick: () => addExisting(router.name) }, t('existingShort')),
    // An empty router has nothing to switch.
    router.members.length > 0 && h('button', { class: 'small act-toggle', onclick: () => stage({ op: 'set_router', router: router.name, enabled: !router.enabled }) }, router.enabled ? t('disable') : t('enable')),
    h('button', { class: 'small act-rename', onclick: () => renameRouter(router.name) }, t('rename')),
    levelsOf(router).length > 0 && h('button', { class: 'small act-levels', onclick: () => editLevels(router.name) }, t('menuLevels')),
    h('button', { class: 'small danger act-delete', onclick: () => deleteRouter(router.name) }, t('del'))));
  details.append(h('ul', { class: 'members' }, router.members.map(m => {
    const base = { list: m.list, router: router.name, model: m.name };
    const child = nests(m) ? byName.get(m.name.toLowerCase()) : null;
    const loops = child && [...path, router.name].some(n => n.toLowerCase() === child.name.toLowerCase());
    return h('li', { class: m.enabled ? '' : 'off', 'data-member': m.name },
      h('div', { class: 'row' },
        h('span', { class: 'name' }, m.name),
        badge(m.status, T[lang].st[m.status]),
        // The graph names the level on the connection; the list names it here.
        backupLevel(m) > 0 && badge('backup', T[lang].backupN(backupLevel(m))),
        m.status === 'cannot-answer' && h('span', { class: 'why' }, T[lang].why[m.reason]),
        loops && badge('cycle', t('cycleBadge')),
        h('span', { class: 'muted break' }, [listLabel(m.list), ...m.sources.filter(s => m.status !== 'upstream' && s !== `login:${m.list.channel}`)].join(' · '), m.priority ? ` · ${t('priority')} ${m.priority}` : ''),
        trafficNote(router.name, m),
        h('span', { class: 'spacer' }),
        probeButton(router.name, m, { class: 'small' }),
        h('button', { class: 'small act-member-toggle', onclick: () => stage({ op: 'set_member', ...base, enabled: !m.enabled }) }, m.enabled ? t('disable') : t('enable')),
        h('button', { class: 'small act-member-replace', onclick: () => replaceMember(router.name, m) }, t('replaceMore')),
        undefinedName(m) && h('button', { class: 'small act-define', onclick: () => pickMember(m.name) }, t('defineIt')),
        h('button', { class: 'small danger act-member-remove', onclick: () => stage({ op: 'remove_member', ...base }) }, t('remove'))),
      child && !loops && routerNode(child, [...path, router.name], byName, true));
  })));
  const addId = `${id} +`;
  const adder = h('details', { class: 'add', open: open.has(addId) },
    h('summary', {}, `+ ${t('addMember')}`), memberForm(undefined, router.name, router.members[0]?.list || router.home));
  adder.addEventListener('toggle', () => adder.open ? open.add(addId) : open.delete(addId));
  details.append(adder);
  return details;
}

/** Top-level routers, plus one entry into any loop nothing else reaches. */
function roots(routers, byName) {
  const used = new Set(routers.flatMap(r => r.members.filter(m => nests(m) && m.name.toLowerCase() !== r.name.toLowerCase()).map(m => m.name.toLowerCase())));
  const seen = new Set();
  const visit = r => {
    if (!r || seen.has(r.name.toLowerCase())) return;
    seen.add(r.name.toLowerCase());
    r.members.filter(nests).forEach(m => visit(byName.get(m.name.toLowerCase())));
  };
  const out = routers.filter(r => !used.has(r.name.toLowerCase()));
  out.forEach(visit);
  for (const r of routers) {
    if (!seen.has(r.name.toLowerCase())) { out.push(r); visit(r); }
  }
  return out;
}

/** One line: when priority matters, and which routers disabling the group would stop. */
async function groupEffect(g, line) {
  if (g.disabled) { line.textContent = t('priorityMatters'); return; }
  const next = await askPreview({ ops: [...ops, { op: 'set_group', group: g.index, disabled: true }] }).catch(() => null);
  if (!next?.view) { line.textContent = t('priorityMatters'); return; }
  const answers = list => list.filter(r => r.enabled && r.usable).map(r => r.name);
  const still = new Set(answers(next.view.routers));
  const stopped = answers(preview.view.routers).filter(name => !still.has(name));
  line.textContent = `${t('priorityMatters')} ${stopped.length ? T[lang].stops(stopped.join(', ')) : t('stopsNothing')}`;
}

function groupCard(g) {
  const priority = h('input', { type: 'number', value: g.priority, step: 1 });
  const id = `group:${g.index}`;
  const effect = h('p', { class: 'hint group-effect' });
  // Rarely needed, and it looks like something to manage: folded away.
  const more = g.editable && h('details', { class: 'advanced', open: open.has(id) },
    h('summary', {}, t('advanced')),
    h('div', { class: 'row' },
      h('label', {}, `${t('priority')} `, priority),
      h('button', { class: 'small', onclick: () => stage({ op: 'set_group', group: g.index, priority: Math.trunc(Number(priority.value) || 0) }) }, t('set')),
      h('button', { class: 'small act-group-toggle', onclick: () => stage({ op: 'set_group', group: g.index, disabled: !g.disabled }) }, g.disabled ? t('enable') : t('disable'))),
    effect);
  if (more) {
    more.addEventListener('toggle', () => {
      if (!more.open) { open.delete(id); return; }
      open.add(id);
      groupEffect(g, effect);
    });
  }
  return h('div', { class: 'card', 'data-group': g.name },
    h('div', { class: 'row' },
      h('span', { class: 'name' }, g.name || `#${g.index + 1}`),
      badge(g.points_here ? 'router' : 'upstream', g.points_here ? t('pointsHere') : t('external')),
      g.disabled && badge('provider-disabled', t('disabledGroup')),
      h('span', { class: 'muted break' }, g.base_url)),
    more);
}

const routingUrl = () => `http://127.0.0.1:${preview.view.settings.port}/v1`;

function newGroupForm() {
  const name = h('input', { value: 'routers', required: true });
  const url = h('input', { value: routingUrl(), required: true, size: 30 });
  return h('form', {
    class: 'form', id: 'new-group',
    onsubmit: e => { e.preventDefault(); stage({ op: 'create_group', name: name.value.trim(), base_url: url.value.trim() }); },
  }, h('label', {}, t('name'), name), h('label', {}, t('baseUrl'), url), h('button', {}, t('newGroup')), h('p', { class: 'hint' }, t('groupHint')));
}

function render() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i]').forEach(el => { el.textContent = t(el.dataset.i); });
  $('login').hidden = !!preview;
  $('app').hidden = !preview;
  $('reload').hidden = $('logout').hidden = $('tabs').hidden = !preview;
  const graph = !!preview && tab === 'graph';
  document.body.classList.toggle('graph-mode', graph);
  $('tabs').setAttribute('aria-label', t('views'));
  for (const name of ['graph', 'list']) {
    $(`tab-${name}`).setAttribute('aria-selected', String(tab === name));
    $(`tab-${name}`).setAttribute('tabindex', tab === name ? '0' : '-1');
  }
  const box = $('message');
  box.hidden = !message;
  box.className = message?.error ? 'error' : '';
  box.textContent = message?.text() || '';
  const bar = $('bar');
  bar.hidden = !preview || (!ops.length && !undo);
  bar.replaceChildren();
  if (!preview) { $('app').replaceChildren(); trafficSync(); return; }
  if (ops.length) {
    bar.append(h('span', {}, T[lang].pending(ops.length)),
      h('button', { class: 'primary', id: 'review', onclick: applyStaged }, t('review')),
      h('button', { id: 'step-back', onclick: stepBack }, t('stepBack')),
      h('button', { id: 'discard', onclick: () => run(async () => { ops = []; say(null); preview = await askPreview(); }) }, t('discard')));
  } else if (undo) {
    bar.append(h('button', { id: 'undo', onclick: undoLast }, t('undo')));
  }
  // Phone sheets stop above the bar, so reviewing is always within reach.
  document.documentElement.style.setProperty('--bar-height', `${bar.hidden ? 0 : bar.offsetHeight}px`);
  // Rebuilding the view must not drop the keyboard user's place.
  const focused = document.activeElement?.dataset?.key;
  const inDetails = !!document.activeElement?.closest?.('#inspector');
  const caret = document.activeElement?.selectionStart;
  trafficSync();
  if (graph) renderGraph();
  else renderList();
  if (focused) {
    const el = document.querySelector(`[data-key="${CSS.escape(focused)}"]`);
    el?.focus({ preventScroll: true });
    // The control used is gone (a removed member, say): stay in the same panel.
    if (!el && inDetails) $('inspector')?.querySelector('h2')?.focus({ preventScroll: true });
    if (el && caret !== undefined && caret !== null) el.setSelectionRange(caret, caret);
  }
}

function renderList() {
  const view = preview.view;
  const byName = new Map(view.routers.map(r => [r.name.toLowerCase(), r]));
  const s = view.settings;
  const live = Live.overview();
  $('app').replaceChildren(...[
    h('h2', {}, t('warnings')),
    h('div', { class: 'card', id: 'warnings' }, view.warnings.length
      ? warningList(view.warnings)
      : h('span', { class: 'muted' }, t('noWarnings'))),
    live && h('div', { class: 'card', id: 'live-status' }, live),
    h('div', { class: 'row heading' }, h('h2', {}, t('routers')), h('span', { class: 'spacer' }),
      h('button', { type: 'button', class: 'primary', id: 'list-new', onclick: () => pickMember(null) }, `+ ${t('newRouter')}`)),
    h('div', { id: 'routers' }, view.routers.length
      ? roots(view.routers, byName).map(r => h('div', { class: `card${r.enabled && !r.usable ? ' dead' : ''}` }, routerNode(r, [], byName)))
      : h('p', { class: 'muted' }, t('noRouters'))),
    h('div', { class: 'card' }, h('strong', {}, t('newRouter')), memberForm('new-router', null, null)),
    h('h2', {}, t('groups')),
    h('p', { class: 'hint' }, t('priorityHint')),
    h('div', { id: 'groups' }, view.groups.length ? view.groups.map(groupCard) : h('p', { class: 'muted' }, t('noGroups'))),
    h('div', { class: 'card' }, newGroupForm()),
    h('h2', {}, t('routing')),
    h('div', { class: 'card' },
      h('div', {}, `${t('strategy')}: ${s.strategy}`),
      h('div', {}, `${t('affinity')}: ${s.session_affinity ? t('yes') : t('no')}${s.session_affinity_ttl ? ` (${s.session_affinity_ttl})` : ''}`),
      h('p', { class: 'hint' }, t('routingHint'))),
  ].filter(Boolean));
}

function showTab(name) {
  tab = name;
  store.set(localStorage, 'rs-view', name);
  say(null);
  render();
}
for (const name of ['graph', 'list']) {
  $(`tab-${name}`).addEventListener('click', () => showTab(name));
}
$('tabs').addEventListener('keydown', e => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  showTab(tab === 'graph' ? 'list' : 'graph');
  $(`tab-${tab}`).focus();
});
document.addEventListener('keydown', e => {
  const typing = e.target.closest?.('input, select, textarea, dialog');
  if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !typing && ops.length) {
    e.preventDefault();
    stepBack();
  }
});

$('login').addEventListener('submit', e => {
  e.preventDefault();
  key = $('key').value;
  $('key').value = '';
  if ($('remember').checked) store.set(sessionStorage, 'rs-key', key);
  run(async () => { say(null); await load(); });
});
$('reload').addEventListener('click', () => run(async () => { say(null); await load(); }));
$('logout').addEventListener('click', () => {
  key = ''; loaded = null; preview = null; undo = null; ops = [];
  Object.assign(G, { selected: null, fitted: false, query: '', isolate: false, sheet: null });
  store.set(sessionStorage, 'rs-key', null);
  say(null);
  render();
});
$('lang').addEventListener('click', () => {
  lang = lang === 'es' ? 'en' : 'es';
  store.set(localStorage, 'rs-lang', lang);
  render();
});
const theme = store.get(localStorage, 'rs-theme');
if (theme) document.documentElement.dataset.theme = theme;
$('theme').addEventListener('click', () => {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = dark ? 'light' : 'dark';
  store.set(localStorage, 'rs-theme', root.dataset.theme);
});
