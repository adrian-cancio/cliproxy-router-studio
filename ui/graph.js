'use strict';
/* The graph view: routers -> members -> who serves them. It draws the preview the
   plugin computed and stages the same operations as the list view. */

Object.assign(T.en, {
  find: 'Search names', newShort: 'Router', palette: 'Routers and models', yourRouters: 'Your routers', availableModels: 'Models you can add',
  grouped: 'By router', combined: 'Combined', layoutLabel: 'Layout', shared: 'shared', topRouter: 'top router', nestedRouter: 'nested router',
  insideOf: 'Inside', colourHint: 'Each router has a number and a colour; its connections use both.', lColour: 'colour and number: the router it comes from', sharedHint: 'Shared: the same router or model, shown once under each router that reaches it.',
  nestedShort: '+ Nested', panelHint: 'Drag a name onto a router. ⋯ has every router action.', existingShort: '+ Existing', userList: n => `Used by ${n}`, details: 'Details', close: 'Close',
  models: 'Models', servedBy: 'Served by', fit: 'Fit', zoomIn: 'Zoom in', zoomOut: 'Zoom out',
  isolate: 'Only this', isolateHint: 'Show only what is connected to the selection',
  canvas: 'Router graph. Arrows pan, plus and minus zoom, 0 fits. Tab reaches the nodes; arrows move between them.',
  addTo: n => `Add to ${n}`, addSome: n => `Add ${n} to a router`, addMemberTo: n => `Add a member to ${n}`,
  chooseRouter: 'Choose a router', noMatch: 'Nothing matches.', more: n => `${n} more; refine the search.`,
  dragHint: 'Drag onto a router, or use +.', already: (m, r) => `${m} cannot be added to ${r}: it is already there, or no list accepts it.`,
  added: (m, r, w) => `Staged: add ${m} to ${r} (${w}). Nothing is saved until you apply.`, makesLoop: ' This creates a loop.', offTag: 'off', removing: 'removing',
  usedBy: 'Used by', accounts: (n, off) => (off ? `${off} of ${n} ${n === 1 ? 'account' : 'accounts'} disabled` : `${n} ${n === 1 ? 'account' : 'accounts'}`), noAccounts: 'no account',
  apiKey: 'API key', loginNode: 'account login', groupNode: 'provider', keyNode: 'API key',
  kindRouter: 'router', kindModel: 'model', cannotShort: 'cannot answer', overview: 'Overview', problems: n => (n === 1 ? '1 problem' : `${n} problems`), nested: 'Nested routers',
  backup: 'backup', backupHint: 'Used only when everything above it in the backup order cannot answer.',
  loop: 'loop', cannot: 'cannot answer', isNew: 'new', toDelete: 'to be removed', changed: 'changed',
  legend: 'Legend', lReady: 'ready', lBackup: 'backup', lOff: 'disabled by you', lBroken: 'cannot answer (✕)', lWarn: 'provider off (!)', lLoop: 'loop', lPending: 'pending change',
  stepBack: 'Undo step', graph: 'Graph', list: 'List', views: 'View',
  storedIn: 'Stored in', pool: 'Members of one level take turns; there is no weight. Levels are the backup order.',
  idle: 'not in use', lIdle: 'not in use',
  emptyGraph: 'No routers yet. Create the first one.', nobody: 'nothing serves it',
});
Object.assign(T.es, {
  find: 'Buscar nombres', newShort: 'Router', palette: 'Routers y modelos', yourRouters: 'Tus routers', availableModels: 'Modelos que puedes añadir',
  grouped: 'Por router', combined: 'Combinado', layoutLabel: 'Disposición', shared: 'compartido', topRouter: 'router principal', nestedRouter: 'router anidado',
  insideOf: 'Dentro de', colourHint: 'Cada router tiene un número y un color; sus conexiones usan los dos.', lColour: 'color y número: el router del que sale', sharedHint: 'Compartido: el mismo router o modelo, repetido bajo cada router que llega a él.',
  nestedShort: '+ Anidado', panelHint: 'Arrastra un nombre sobre un router. En ⋯ están todas las acciones de cada router.', existingShort: '+ Existente', userList: n => `Lo usan ${n}`, details: 'Detalles', close: 'Cerrar',
  models: 'Modelos', servedBy: 'Lo sirve', fit: 'Ajustar', zoomIn: 'Acercar', zoomOut: 'Alejar',
  isolate: 'Solo esto', isolateHint: 'Mostrar solo lo conectado con la selección',
  canvas: 'Grafo de routers. Las flechas desplazan, más y menos hacen zoom, 0 ajusta. Tab llega a los nodos; las flechas pasan de uno a otro.',
  addTo: n => `Añadir a ${n}`, addSome: n => `Añadir ${n} a un router`, addMemberTo: n => `Añadir un miembro a ${n}`,
  chooseRouter: 'Elige un router', noMatch: 'No hay coincidencias.', more: n => `${n} más; afina la búsqueda.`,
  dragHint: 'Arrastra sobre un router, o usa +.', already: (m, r) => `${m} no se puede añadir a ${r}: ya está, o ninguna lista lo admite.`,
  added: (m, r, w) => `Pendiente: añadir ${m} a ${r} (${w}). No se guarda nada hasta aplicar.`, makesLoop: ' Esto crea un bucle.', offTag: 'apagado', removing: 'se quita',
  usedBy: 'Lo usan', accounts: (n, off) => (off ? `${off} de ${n} ${n === 1 ? 'cuenta desactivada' : 'cuentas desactivadas'}` : `${n} ${n === 1 ? 'cuenta' : 'cuentas'}`), noAccounts: 'sin cuenta',
  apiKey: 'clave API', loginNode: 'cuenta', groupNode: 'proveedor', keyNode: 'clave API',
  kindRouter: 'router', kindModel: 'modelo', cannotShort: 'no puede responder', overview: 'Resumen', problems: n => (n === 1 ? '1 problema' : `${n} problemas`), nested: 'Routers anidados',
  backup: 'respaldo', backupHint: 'Solo se usa cuando nada de lo que va antes en el orden de respaldo puede responder.',
  loop: 'bucle', cannot: 'no puede responder', isNew: 'nuevo', toDelete: 'se quitará', changed: 'cambiado',
  legend: 'Leyenda', lReady: 'listo', lBackup: 'respaldo', lOff: 'desactivado por ti', lBroken: 'no puede responder (✕)', lWarn: 'proveedor apagado (!)', lLoop: 'bucle', lPending: 'cambio pendiente',
  stepBack: 'Deshacer paso', graph: 'Grafo', list: 'Lista', views: 'Vista',
  storedIn: 'Se guarda en', pool: 'Los miembros de un mismo nivel se turnan; no hay peso. Los niveles son el orden de respaldo.',
  idle: 'sin uso', lIdle: 'sin uso',
  emptyGraph: 'Aún no hay routers. Crea el primero.', nobody: 'nadie lo sirve',
});

const G = {
  x: 0, y: 0, z: 1, fitted: false, narrow: false, query: '', selected: null, isolate: false,
  sheet: null, active: null, layout: null, legend: false, numbers: new Map(), model: null,
  // 'grouped', 'combined' or, until chosen, whichever suits the size.
  arrangement: store.get(localStorage, 'rs-layout'),
};
const SVG = 'http://www.w3.org/2000/svg';
const lower = s => s.toLowerCase();
const narrowNow = () => matchMedia('(max-width: 899px)').matches;

function svg(tag, props, ...children) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== false) el.setAttribute(k, v);
  }
  el.append(...children.flat().filter(Boolean));
  return el;
}

const ICONS = {
  router: 'M2 8h4l4-4h4M6 8l4 4h4M12 2l2 2-2 2M12 10l2 2-2 2',
  model: 'M8 1.8 13.5 5v6L8 14.2 2.5 11V5zM2.8 5.2 8 8.2l5.2-3M8 8.2v5.8',
  provider: 'M3 3.5h10v3.5H3zM3 9h10v3.5H3zM5 5.3h.1M5 10.8h.1',
  plus: 'M8 3v10M3 8h10', minus: 'M3 8h10', grip: 'M6 4h.1M10 4h.1M6 8h.1M10 8h.1M6 12h.1M10 12h.1',
  close: 'M4 4l8 8M12 4l-8 8', more: 'M3.5 8h.1M8 8h.1M12.5 8h.1',
};
const icon = name => svg('svg', { viewBox: '0 0 16 16', class: `icon i-${name}`, 'aria-hidden': 'true', focusable: 'false' }, svg('path', { d: ICONS[name] }));

/* ---- model of the graph ---- */

const listId = l => (l.kind === 'oauth' ? `o:${l.channel}` : `c:${l.group}`);
const memberId = (router, m) => `e:${lower(router)}|${lower(m.name)}|${listId(m.list)}`;

/** Who serves a model member: provider labels as the plugin names them. */
const providersOf = m => (m.list.kind === 'oauth' ? [`login:${m.list.channel}`] : m.sources);

function providerNode(label, view) {
  const id = `p:${label}`;
  if (label.startsWith('login:')) {
    const channel = label.slice(6);
    const files = inventory.files.filter(f => f.provider === channel);
    const off = files.filter(f => f.disabled).length;
    return { id, kind: 'provider', type: 'login', name: channel, channel, total: files.length, offCount: off,
      state: !files.length ? 'dead' : off === files.length ? 'blocked' : 'ok' };
  }
  if (label.startsWith('key:')) return { id, kind: 'provider', type: 'key', name: label.slice(4), state: 'ok' };
  const group = view.groups.find(g => g.name === label);
  return { id, kind: 'provider', type: 'group', name: label, group: group?.index, state: group?.disabled ? 'blocked' : 'ok' };
}

/** The priorities of a router's backup levels, first choice first. */
const tiers = (router, view) => levelsOf(router, view).map(level => level[0].priority);

/** Can `from` get back to `to` through enabled router members? */
function leadsTo(byName, from, to, seen = new Set()) {
  return (byName.get(from)?.members || []).some(m => {
    const next = lower(m.name);
    if (!m.router || !m.enabled || m.status === 'provider-disabled') return false;
    if (next === to) return true;
    if (seen.has(next)) return false;
    seen.add(next);
    return leadsTo(byName, next, to, seen);
  });
}

/** The staged view plus, as ghosts, what the staged changes take away. */
function graphModel() {
  const view = preview.view;
  const base = loaded.base;
  const byName = new Map(view.routers.map(r => [lower(r.name), r]));
  const renames = ops.filter(o => o.op === 'rename_router').map(o => [lower(o.router), lower(o.to)]);
  const renamed = name => renames.reduce((n, [from, to]) => (n === from ? to : n), lower(name));
  const before = new Map();
  const beforeRouters = new Map();
  for (const r of base.routers) {
    beforeRouters.set(renamed(r.name), r);
    for (const m of r.members) {
      const target = m.router ? renamed(m.name) : m.name;
      before.set(memberId(renamed(r.name), { ...m, name: target }), { router: r, m: { ...m, name: target }, was: m });
    }
  }

  const releveled = new Set(ops.filter(o => o.op === 'set_levels').map(o => renamed(o.router)));
  const stays = (router, name) => releveled.has(renamed(router)) && byName.get(renamed(router))?.members.some(m => lower(m.name) === lower(name));
  const oldCopy = (router, name) => (releveled.has(lower(router)) ? [...before.values()].find(x => renamed(x.router.name) === lower(router) && lower(x.m.name) === lower(name)) : null);

  const nodes = new Map();
  const edges = [];
  const node = n => {
    if (!nodes.has(n.id)) nodes.set(n.id, n);
    return nodes.get(n.id);
  };
  const renamedTo = new Set(renames.map(([, to]) => to));
  const routerPending = (name) => {
    const old = beforeRouters.get(lower(name));
    if (!old) return 'added';
    return renamedTo.has(lower(name)) || old.enabled !== byName.get(lower(name)).enabled ? 'changed' : null;
  };
  const routerNodeOf = (name, ghost) => node({
    id: `r:${lower(name)}`, kind: 'router', name, router: ghost ? null : byName.get(lower(name)),
    state: ghost ? 'removed' : routerState(byName.get(lower(name))),
    pending: ghost ? 'removed' : ops.length ? routerPending(name) : null,
  });
  const addMember = (router, m, ghost) => {
    const from = routerNodeOf(ghost && !byName.has(lower(router)) ? router : byName.get(lower(router)).name, !byName.has(lower(router)));
    let to;
    if (m.router) {
      to = routerNodeOf(byName.get(lower(m.name))?.name || m.name, !byName.has(lower(m.name)));
    } else {
      const providers = providersOf(m);
      to = node({ id: `m:${lower(m.name)}|${providers.join()}`, kind: 'model', name: m.name, providers, state: 'ok' });
      for (const label of providers) {
        const p = node(providerNode(label, view));
        const id = `s:${to.id}>${p.id}`;
        if (!edges.some(e => e.id === id)) edges.push({ id, from: to.id, to: p.id, kind: 'serves', state: p.state === 'ok' ? 'serves' : p.state === 'blocked' ? 'warn' : 'broken' });
      }
      if (!providers.length) to.state = 'dead';
      else if (providers.every(l => providerNode(l, view).state === 'blocked')) to.state = 'blocked';
    }
    if (!ghost && m.status === 'unavailable') to.state = 'dead';
    const id = memberId(from.name, m);
    const old = before.get(id) || oldCopy(from.name, m.name);
    const edge = { id, from: from.id, to: to.id, kind: 'member', member: m, router: from.name, state: 'ok', backup: false, pending: null };
    // What the running proxy has for this connection; staged changes may rename or move it.
    if (old) edge.saved = { router: old.router.name, member: old.was };
    if (ghost) Object.assign(edge, { state: 'removed', pending: 'removed' });
    else {
      const r = byName.get(lower(from.name));
      if (!m.enabled) edge.state = 'off';
      else if (m.router && (m.status === 'router' || m.reason === 'loop') && leadsTo(byName, lower(m.name), lower(from.name))) edge.state = 'loop';
      else if (m.router && lower(m.name) === lower(from.name)) edge.state = 'loop';
      else if (m.status === 'provider-disabled' || m.status === 'ignored') edge.state = 'warn';
      else if (m.status === 'unavailable' || m.status === 'cannot-answer') edge.state = 'broken';
      edge.level = inOrder(view, m) ? tiers(r, view).indexOf(m.priority) : 0;
      edge.backup = edge.level > 0;
      if (ops.length) edge.pending = !old ? 'added' : old.m.enabled !== m.enabled || old.m.priority !== m.priority || old.m.status !== m.status ? 'changed' : null;
    }
    edges.push(edge);
  };
  view.routers.forEach(r => routerNodeOf(r.name));
  for (const r of view.routers) r.members.forEach(m => addMember(r.name, m, false));
  if (ops.length) {
    const now = new Set(edges.map(e => e.id));
    for (const [id, { router, m }] of before) {
      if (!now.has(id) && !stays(router.name, m.name)) addMember(byName.get(renamed(router.name))?.name || router.name, m, true);
    }
  }
  return { nodes, edges };
}

/** Each router's number (top routers first); its colour follows from it. */
function numberRouters(model) {
  const roots = rootsOf(model);
  const rest = [...model.nodes.values()].filter(n => n.kind === 'router' && !roots.includes(n.id)).map(n => n.id);
  return new Map([...roots, ...rest].map((id, i) => [id, i + 1]));
}
const hue = n => `hue-${(n - 1) % HUES}`;
const numberTag = (id, extra = '') => {
  const n = G.numbers.get(id);
  return n && h('span', { class: `num ${hue(n)} ${extra}`, title: G.model?.nodes.get(id)?.name, 'aria-hidden': 'true' }, String(n));
};
/** Routers that list the node directly. */
const usersOf = (model, id) => [...new Set(model.edges.filter(e => e.kind === 'member' && e.to === id).map(e => e.from))]
  .sort((a, b) => G.numbers.get(a) - G.numbers.get(b));

function routerState(r) {
  if (!r.enabled) return 'off';
  if (r.in_cycle) return 'loop';
  return r.usable ? 'ok' : 'dead';
}

/** Nodes and edges reachable from `id` in one direction, `id` included. */
function walk(edges, id, down, out = { nodes: new Set(), edges: new Set() }) {
  out.nodes.add(id);
  const seen = new Set([id]);
  const queue = [id];
  while (queue.length) {
    const at = queue.pop();
    for (const e of edges) {
      const [a, b] = down ? [e.from, e.to] : [e.to, e.from];
      if (a !== at) continue;
      out.edges.add(e.id);
      out.nodes.add(b);
      if (!seen.has(b)) { seen.add(b); queue.push(b); }
    }
  }
  return out;
}

/** A link that is off, cannot answer or is going away carries nothing. A loop does:
    requests go round it. */
const carries = e => ['ok', 'serves', 'loop'].includes(e.state);
const notOff = e => e.state !== 'off';

/** What can be got to from `seeds` over the links that `passes` lets through. */
function reached(model, seeds, passes) {
  const out = { nodes: new Set(seeds), edges: new Set() };
  const queue = [...seeds];
  while (queue.length) {
    const at = queue.pop();
    for (const e of model.edges) {
      if (e.from !== at || !passes(e)) continue;
      out.edges.add(e.id);
      if (!out.nodes.has(e.to)) { out.nodes.add(e.to); queue.push(e.to); }
    }
  }
  return out;
}

/** What each lane uses (`live`), and what the user's own switches leave in it (`kept`).
    A lane starts at its router; all together start at every router that is on and can
    answer, or that nothing lists. */
function reachIn(model, lanes) {
  const tops = new Set(rootsOf(model));
  const on = id => !!model.nodes.get(id)?.router?.enabled;
  return lanes.map(lane => {
    const seeds = lane.root ? [lane.root].filter(on)
      : [...model.nodes.values()].filter(n => on(n.id) && (n.router.usable || tops.has(n.id))).map(n => n.id);
    return { live: reached(model, seeds, carries), kept: reached(model, seeds, notOff) };
  });
}

/** Everything on a path through a node or a connection. */
function related(model, selected) {
  if (!selected) return null;
  const edge = selected.startsWith('e:') && model.edges.find(e => e.id === selected);
  const ids = edge ? [edge.from, edge.to] : [selected];
  if (!model.nodes.has(ids[0])) return null;
  const out = walk(model.edges, ids[0], false);
  walk(model.edges, ids[edge ? 1 : 0], true, out);
  if (edge) out.edges.add(edge.id);
  return out;
}

/* ---- words ---- */

const reasonText = code => (code ? T[lang].why[code] : '');
const statusText = m => (m.status === 'cannot-answer' ? `${t('cannot')}: ${reasonText(m.reason)}` : T[lang].st[m.status]);

function nodeMeta(n) {
  if (n.kind === 'router') {
    if (n.pending === 'removed') return t('toDelete');
    const r = n.router;
    const bits = [];
    if (!r.members.length) bits.push(t('emptyRouter'));
    else if (!r.enabled) bits.push(t('routerOff'));
    else if (!r.usable) bits.push(t('cannotShort'));
    else bits.push(T[lang].usable(r.usable, r.members.length));
    const backups = levelsOf(r).length - 1;
    if (r.enabled && backups > 0) bits.push(T[lang].backups(backups));
    if (r.in_cycle) bits.push(t('loop'));
    if (n.pending === 'added') bits.push(t('isNew'));
    if (n.pending === 'changed') bits.push(t('changed'));
    return bits.join(' · ');
  }
  if (n.kind === 'model') {
    if (n.state === 'dead') return t('nobody');
    if (n.state === 'blocked') return T[lang].st['provider-disabled'];
    // On a phone the provider column is usually off screen.
    return G.narrow ? n.providers.map(l => l.replace(/^(login|key):/, '')).join(', ') : t('kindModel');
  }
  if (n.type === 'login') return n.total ? T[lang].accounts(n.total, n.offCount) : t('noAccounts');
  if (n.type === 'key') return t('keyNode');
  return n.state === 'blocked' ? `${t('group')} · ${t('disabledGroup')}` : t('groupNode');
}

function edgeText(e) {
  const m = e.member;
  const bits = [e.pending === 'removed' ? t('toDelete') : e.state === 'loop' ? t('loop') : statusText(m)];
  if (e.backup) bits.push(T[lang].backupN(e.level));
  if (e.pending === 'added') bits.push(t('isNew'));
  if (e.pending === 'changed') bits.push(t('changed'));
  return bits.join(' · ');
}

/* ---- staging members ---- */

/** Every name that can become a member, with where it comes from. */
function candidates() {
  const out = new Map();
  for (const a of preview.view.available) out.set(a.name, { name: a.name, router: a.router, sources: new Set(a.sources) });
  for (const list of destinations().filter(l => l.kind === 'oauth')) {
    for (const c of choices(list)) {
      const known = out.get(c.name) || { name: c.name, router: false, sources: new Set() };
      known.sources.add(`login:${list.channel}`);
      out.set(c.name, known);
    }
  }
  return [...out.values()].sort((a, b) => b.router - a.router || a.name.localeCompare(b.name));
}

/** The lists that would accept `model` as a member of `router`. */
function listsFor(router, model) {
  if (lower(router) === lower(model)) return [];
  const mine = preview.view.routers.find(r => lower(r.name) === lower(router))?.members || [];
  return destinations().filter(list => {
    const here = mine.filter(m => listId(m.list) === listId(list));
    if (here.some(m => lower(m.name) === lower(model))) return false;
    if (list.kind === 'oauth' && here.some(m => m.enabled)) return false;
    return choices(list, router).some(c => c.name === model);
  });
}

/** What to say once a member is staged. */
const addedNote = (model, router, list) => () => {
  const loops = preview.view.warnings.some(w => w.code === 'cycle' && !loaded.warnings.includes(JSON.stringify(w)));
  return `${T[lang].added(model, router, listLabel(list))}${loops ? t('makesLoop') : ''}`;
};

/** The list to use without asking, when there is no real choice. */
function obviousList(router, valid) {
  if (valid.length === 1) return valid[0];
  const r = preview.view.routers.find(x => lower(x.name) === lower(router));
  // An empty router remembers the list it was in.
  const used = new Set((r?.members.length ? r.members.map(m => m.list) : r?.home ? [r.home] : []).map(listId));
  const own = valid.filter(l => used.has(listId(l)));
  return own.length === 1 ? own[0] : null;
}

const listOption = l => h('option', { value: listKey(l) },
  l.planned ? `${t('group')}: ${l.planned} · ${t('isNew')}` : l.kind === 'compat' ? `${listLabel(l)} · ${t('priority').toLowerCase()} ${groupOf(l).priority}` : listLabel(l));

async function addToRouter(router, model, planned = null) {
  const valid = listsWith(router, model, planned);
  const held = heldBy(router, model);
  if (!valid.length && !held && !couldGroup(router, model)) { say(() => T[lang].already(model, router), true); render(); return; }
  // A second copy in another list (a backup tier, say) is never chosen silently.
  const listed = preview.view.routers.find(r => lower(r.name) === lower(router))?.members.some(m => lower(m.name) === lower(model));
  let list = listed || held ? null : obviousList(router, valid);
  if (!list) {
    const where = h('select', { id: 'where' });
    const update = () => {
      const lists = listsWith(router, model, offer.plan() || planned);
      fillLists(where, lists);
      offer.show(!lists.length, !!routerNamed(model));
    };
    const offer = groupOffer(update);
    let replacing = null;
    const taken = heldNote(router, member => { replacing = member; $('cancel').click(); });
    taken.show(held);
    update();
    const yes = await dialog(`${model} → ${router}`, [taken.box, h('label', {}, t('storedIn'), where), offer.box], t('add'),
      () => stillMissing([!where.value && 'needWhere']));
    if (replacing) return replaceMember(router, replacing, model);
    if (!yes) return;
    list = JSON.parse(where.value);
  }
  if (!await loopAccepted(router, model)) return;
  G.selected = `r:${lower(router)}`;
  G.sheet = null;
  await stage(addOps({ list, router, model }), addedNote(model, router, list));
}

/** A searchable listbox: arrows move, Enter confirms the dialog. */
function searchList(items, render) {
  let picked = null;
  const input = h('input', { type: 'search', class: 'picker-search', placeholder: t('find'), 'aria-label': t('find'), autocomplete: 'off', autofocus: true });
  const box = h('div', { class: 'picker', role: 'listbox', 'aria-label': t('find') });
  const note = h('p', { class: 'hint' });
  const listeners = [];
  let shown = [];
  const choose = item => {
    if (item?.blocked) return;
    picked = item;
    [...box.children].forEach((el, i) => el.setAttribute('aria-selected', shown[i] === item));
    box.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    listeners.forEach(f => f(item));
  };
  const fill = () => {
    const q = lower(input.value.trim());
    const found = items.filter(i => lower(i.name).includes(q));
    shown = found.slice(0, 80);
    box.replaceChildren(...shown.map(item => h('div', {
      class: 'option', role: 'option', 'data-name': item.name, 'aria-selected': 'false', 'aria-disabled': item.blocked ? 'true' : undefined,
      onclick: () => choose(item), ondblclick: () => { if (!item.blocked) $('confirm').click(); },
    }, render(item))));
    note.textContent = !found.length ? t('noMatch') : found.length > shown.length ? T[lang].more(found.length - shown.length) : '';
    picked = null;
    choose(shown.find(i => !i.blocked) || null);
  };
  input.addEventListener('input', fill);
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const at = shown.indexOf(picked) + (e.key === 'ArrowDown' ? 1 : -1);
      if (shown[at]) choose(shown[at]);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      $('confirm').click();
    }
  });
  return { nodes: [input, box, note], fill, value: () => picked, onchange: f => listeners.push(f), refresh: () => choose(picked), choose: item => item && choose(item) };
}

const candidateRow = c => [icon(c.router ? 'router' : 'model'), h('span', { class: 'name' }, c.name),
  h('span', { class: 'muted' }, c.router ? t('kindRouter') : [...c.sources].join(', '))];

/** A searchable picker for a new member of `router`, or for a whole new router. */
async function pickMember(router, preferred = '') {
  const items = candidates().filter(c => !router || canHold(router, c.name));
  const name = router ? null : h('input', { id: 'new-name', maxlength: 200, autocomplete: 'off', autofocus: true });
  const where = h('select', { id: 'where' });
  const list = searchList(items, candidateRow);
  const warn = h('p', { class: 'alert', id: 'loop-warning', hidden: true });
  const target = () => router || name.value.trim();
  const update = () => {
    const item = list.value();
    const at = target() || '\n';
    const valid = item ? listsWith(at, item.name, offer.plan()) : [];
    fillLists(where, valid, router && obviousList(router, valid));
    offer.show(!!item && !listsFor(at, item.name).length && couldGroup(at, item.name), item?.router);
    taken?.show(item ? heldBy(router, item.name) : null);
    const loops = !!item && !!target() && wouldLoop(target(), item.name);
    warn.hidden = !loops;
    warn.textContent = loops ? T[lang].loopText(item.name, target()) : '';
  };
  const offer = groupOffer(update);
  let replacing = null;
  const taken = router && heldNote(router, member => { replacing = [member, list.value().name]; $('cancel').click(); });
  list.onchange(update);
  name?.addEventListener('input', list.refresh);
  list.fill();
  if (preferred) list.choose(items.find(c => c.name === preferred));
  const body = [name && h('label', {}, t('name'), name), ...list.nodes, h('label', {}, t('storedIn'), where), taken && taken.box, offer.box, warn, h('p', { class: 'hint' }, t('pool'))];
  const yes = await dialog(router ? T[lang].addMemberTo(router) : t('newRouter'), body.filter(Boolean), router ? t('add') : t('create'),
    () => stillMissing([!target() && 'needName', !list.value() && 'needMember', !where.value && 'needWhere'],
      router ? '' : nameProblem(target(), list.value()?.name)));
  if (replacing) return replaceMember(router, ...replacing);
  if (!yes) return;
  const into = target();
  const model = list.value().name;
  const chosen = JSON.parse(where.value);
  G.selected = `r:${lower(into)}`;
  G.sheet = null;
  await stage(addOps({ list: chosen, router: into, model }), addedNote(model, into, chosen));
}

/** Keyboard and click alternative to dragging a name from the palette. */
async function addName(model, ask = false) {
  const selected = !ask && G.selected?.startsWith('r:') && preview.view.routers.find(r => `r:${lower(r.name)}` === G.selected);
  if (selected) return addToRouter(selected.name, model);
  if (!preview.view.routers.length) return pickMember(null, model);
  const items = preview.view.routers.filter(r => canHold(r.name, model)).map(r => ({ name: r.name }));
  const list = searchList(items, r => [icon('router'), h('span', { class: 'name' }, r.name)]);
  const needs = () => !!list.value() && !listsFor(list.value().name, model).length && !heldBy(list.value().name, model);
  const offer = groupOffer(() => {});
  list.onchange(() => offer.show(needs(), !!routerNamed(model)));
  list.fill();
  const yes = await dialog(T[lang].addSome(model), [...list.nodes, offer.box], t('add'),
    () => stillMissing([!list.value() && 'needRouter', needs() && !offer.plan() && 'needWhere']));
  if (yes) await addToRouter(list.value().name, model, offer.plan());
}

/* ---- dragging a name onto a router ---- */

let dragged = false;

function dragSource(el, name, handleOnly) {
  el.addEventListener('pointerdown', e => {
    if (e.button !== 0 || (e.pointerType === 'touch' && !handleOnly)) return;
    const from = [e.clientX, e.clientY];
    let ghost = null;
    let target = null;
    const move = ev => {
      if (!ghost) {
        if (Math.hypot(ev.clientX - from[0], ev.clientY - from[1]) < 7) return;
        ghost = h('div', { class: 'ghost' }, name);
        document.body.append(ghost);
        document.body.classList.add('dragging');
        G.sheet = null;
        $('app').querySelector('.studio')?.removeAttribute('data-sheet');
        for (const n of document.querySelectorAll('.node.router[data-router]')) {
          n.classList.toggle('droppable', canHold(n.dataset.router, name));
        }
      }
      ghost.style.left = `${ev.clientX + 10}px`;
      ghost.style.top = `${ev.clientY + 10}px`;
      const next = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.node.router[data-router]') || null;
      if (next !== target) {
        target?.classList.remove('over');
        next?.classList.add('over');
        target = next;
      }
    };
    const end = ev => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('keydown', escape);
      if (!ghost) return;
      ghost.remove();
      document.body.classList.remove('dragging');
      document.querySelectorAll('.node.droppable, .node.over').forEach(n => n.classList.remove('droppable', 'over'));
      dragged = true;
      setTimeout(() => { dragged = false; }, 0);
      if (ev.type === 'pointerup' && target && lower(target.dataset.router) !== lower(name)) addToRouter(target.dataset.router, name);
    };
    const escape = ev => { if (ev.key === 'Escape') end(ev); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('keydown', escape);
  });
}

/* ---- pan and zoom ---- */

const stageEl = () => $('app').querySelector('.world');
function transform() {
  const world = stageEl();
  if (!world) return;
  world.style.transform = `translate(${G.x}px, ${G.y}px) scale(${G.z})`;
  const canvas = world.parentElement;
  canvas.style.backgroundPosition = `${G.x}px ${G.y}px`;
  canvas.style.backgroundSize = `${22 * G.z}px ${22 * G.z}px`;
  const level = $('zoom-level');
  if (level) level.textContent = `${Math.round(G.z * 100)}%`;
}

function zoomAt(factor, cx, cy) {
  const z = Math.min(2, Math.max(0.2, G.z * factor));
  G.x = cx - (cx - G.x) * (z / G.z);
  G.y = cy - (cy - G.y) * (z / G.z);
  G.z = z;
  transform();
}
const zoomCentre = factor => {
  const c = $('canvas');
  zoomAt(factor, c.clientWidth / 2, c.clientHeight / 2);
};

/** The height the floating tools cover: they take a second row when they do not fit. */
const toolsRoom = c => Math.max(52, (c.querySelector('.canvas-tools')?.offsetHeight || 0) + 14);

/** Show the graph; unless asked for everything, never so small it cannot be read. */
function fit(everything) {
  const c = $('canvas');
  const l = G.layout;
  if (!c || !l || !c.clientWidth) return;
  const least = everything === true ? 0.2 : G.narrow ? 0.72 : 0.78;
  const top = toolsRoom(c);
  G.z = Math.max(least, Math.min(1.15, (c.clientWidth - 8) / l.width, (c.clientHeight - top - 38) / l.height));
  G.x = Math.max(4, (c.clientWidth - l.width * G.z) / 2);
  G.y = Math.max(top, (c.clientHeight - l.height * G.z) / 2);
  transform();
}

/** Bring a node into view, moving as little as possible unless `middle`. */
function reveal(id, middle = false) {
  const c = $('canvas');
  const v = G.layout?.boxes.get(id) || boxOf(id);
  if (!c || !v) return;
  const left = v.x * G.z + G.x;
  const top = v.y * G.z + G.y;
  const w = v.w * G.z;
  const tall = v.h * G.z;
  // A phone sheet covers the lower part of the canvas.
  const sheet = G.narrow && G.sheet ? document.getElementById(G.sheet) : null;
  const visible = sheet ? Math.max(110, sheet.getBoundingClientRect().top - c.getBoundingClientRect().top) : c.clientHeight;
  if (middle) {
    G.x += c.clientWidth / 2 - (left + w / 2);
    // Above a sheet there is little room: centre in what the tools leave free.
    const above = sheet ? Math.max(0, Math.min(toolsRoom(c), visible - tall)) : 0;
    G.y += (above + visible) / 2 - (top + tall / 2);
  } else {
    if (left < 8) G.x += 8 - left;
    else if (left + w > c.clientWidth - 8) G.x += c.clientWidth - 8 - left - w;
    const room = toolsRoom(c);
    if (top < room) G.y += room - top;
    else if (top + tall > visible - 8) G.y += visible - 8 - top - tall;
  }
  transform();
}

function panAndZoom(canvas) {
  const pointers = new Map();
  let moved = false;
  let background = false;
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('.canvas-tools, .arrangement, .legend, .node-add, .node-menu, .grip')) return;
    // A mouse drag that starts on a node carries the name; a finger pans.
    const onItem = e.target.closest('.node, .edge-hit, .tag, .from');
    if (onItem && e.pointerType !== 'touch') return;
    if (!pointers.size) { moved = false; background = !onItem; }
    else moved = true;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
  });
  canvas.addEventListener('pointermove', e => {
    const before = pointers.get(e.pointerId);
    if (!before) return;
    const dx = e.clientX - before[0];
    const dy = e.clientY - before[1];
    if (!moved && Math.abs(dx) + Math.abs(dy) < 5) return;
    moved = true;
    // Capturing only now leaves a plain tap to the element under it.
    if (!canvas.hasPointerCapture(e.pointerId)) canvas.setPointerCapture(e.pointerId);
    const others = [...pointers].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (!others.length) {
      G.x += dx;
      G.y += dy;
      transform();
    } else {
      const [ox, oy] = others[0];
      const was = Math.hypot(before[0] - ox, before[1] - oy);
      const is = Math.hypot(e.clientX - ox, e.clientY - oy);
      const rect = canvas.getBoundingClientRect();
      G.x += dx / 2;
      G.y += dy / 2;
      if (was > 0) zoomAt(is / was, (e.clientX + ox) / 2 - rect.left, (e.clientY + oy) / 2 - rect.top);
    }
  });
  const lift = e => {
    if (!pointers.delete(e.pointerId)) return;
    if (!pointers.size && !moved && background && G.selected && e.type === 'pointerup') select(null);
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('wheel', e => {
    if (e.target.closest('.legend')) return;
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0016)), e.clientX - rect.left, e.clientY - rect.top);
  }, { passive: false });
  // Focusing a node must not scroll the clipped canvas behind the transform's back.
  canvas.addEventListener('scroll', () => { canvas.scrollTop = 0; canvas.scrollLeft = 0; });
  canvas.addEventListener('keydown', e => {
    if (e.target !== canvas) return;
    const step = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
    if (step) { G.x += step[0]; G.y += step[1]; transform(); }
    else if (e.key === '+' || e.key === '=') zoomCentre(1.2);
    else if (e.key === '-') zoomCentre(1 / 1.2);
    else if (e.key === '0') fit(true);
    else return;
    e.preventDefault();
  });
}

/* ---- rendering ---- */

/** The box to show for a node: the one in use, else its first copy. */
function boxOf(id) {
  const active = G.layout?.boxes.get(G.active);
  if (active?.id === id) return active;
  return [...(G.layout?.boxes.values() || [])].filter(b => b.id === id).sort((a, b) => a.rank - b.rank || a.y - b.y)[0];
}

function select(id, { open: show = true, middle = false, key = null } = {}) {
  G.selected = id;
  if (key) G.active = key;
  G.sheet = id && show ? 'inspector' : G.sheet === 'inspector' ? null : G.sheet;
  if (!id) G.isolate = false;
  render();
  if (id && !id.startsWith('e:') && !key) {
    const box = boxOf(id);
    if (box && box.key !== G.active) { G.active = box.key; render(); }
  }
  // Jumping there from a list must land at a size that can be read.
  if (id && middle) G.z = Math.max(G.z, 0.85);
  if (id) reveal(id, middle || (G.narrow && G.sheet === 'inspector'));
}

/** Arrows: left and right follow edges, up and down walk the column. */
function moveFocus(key, arrow) {
  const v = G.layout.boxes.get(key);
  let next;
  if (arrow === 'ArrowUp' || arrow === 'ArrowDown') {
    const column = G.layout.columns[v.rank].filter(b => !b.dummy).sort((a, b) => a.y - b.y);
    next = column[column.findIndex(b => b.key === key) + (arrow === 'ArrowDown' ? 1 : -1)];
  } else {
    const right = arrow === 'ArrowRight';
    next = G.layout.links.filter(l => (right ? l.from : l.to) === v).map(l => (right ? l.to : l.from))
      .sort((a, b) => a.y - b.y)[0];
  }
  if (!next) return;
  G.active = next.key;
  const el = document.querySelector(`[data-key="${CSS.escape(`node:${next.key}`)}"]`);
  document.querySelectorAll('.node button').forEach(b => b.setAttribute('tabindex', b.closest('.node') === el.closest('.node') ? '0' : '-1'));
  el.focus({ preventScroll: true });
  reveal(next.key);
}

/** A top router's path is its own lane; anything else is lit wherever it is repeated. */
function laneOf(id) {
  const at = G.layout?.grouped ? G.layout.bands.findIndex(b => b.root === id && !Traffic.direct.has(id)) : -1;
  return at < 0 ? null : String(at);
}

/** Light one router's or model's whole path and dim the rest, without rebuilding. */
function spotlight(id) {
  const world = stageEl();
  if (!world || !G.model) return;
  const lit = id && !document.body.classList.contains('dragging') ? related(G.model, id) : null;
  const lane = laneOf(id);
  const here = at => lane === null || at === lane;
  world.classList.toggle('spot', !!lit);
  for (const el of world.querySelectorAll('[data-node]')) el.classList.toggle('lit', !!lit && lit.nodes.has(el.dataset.node) && here(el.dataset.box.split('/')[0]));
  for (const el of world.querySelectorAll('[data-of]')) el.classList.toggle('lit', !!lit && lit.edges.has(el.dataset.of) && here(el.dataset.lane));
}

/** A card, not yet placed: its text decides how tall it has to be. */
function nodeView(model, n, { users, repeated, off }) {
  const meta = nodeMeta(n);
  const number = G.numbers.get(n.id);
  const main = h('button', {
    type: 'button', class: 'node-main', title: n.name, 'aria-pressed': String(G.selected === n.id),
    'aria-label': [`${t({ router: 'kindRouter', model: 'kindModel', provider: 'servedBy' }[n.kind])}${number ? ` ${number}` : ''}: ${n.name}. ${meta}`,
      n.kind === 'provider' && Live.cardText(n),
      users.length > 1 && T[lang].userList(users.map(id => model.nodes.get(id)?.name).join(', ')), repeated && t('shared')].filter(Boolean).join('. '),
    onclick: () => { if (!dragged) select(n.id, { key: main.closest('.node').dataset.box }); },
    onkeydown: e => {
      if (e.key.startsWith('Arrow')) { e.preventDefault(); moveFocus(main.closest('.node').dataset.box, e.key); }
      else if (e.key === 'Escape') { e.preventDefault(); select(null); }
    },
    onfocus: () => { if (main.matches(':focus-visible')) spotlight(n.id); },
    onblur: () => spotlight(null),
  }, number ? numberTag(n.id, 'tile') : icon(n.kind), h('span', { class: 'node-text' },
    h('span', { class: 'node-name' }, n.name),
    // Taken out again in the lanes that still have it on.
    off && h('span', { class: 'node-off' }, t('offTag')),
    h('span', { class: 'node-meta' }, h('span', { class: 'dot' }), h('span', {}, meta)),
    n.kind === 'provider' && Live.card(n),
    (users.length > 1 || repeated) && h('span', { class: 'node-users', title: repeated ? t('sharedHint') : undefined },
      h('span', {}, repeated ? `⧉ ${t('shared')}` : t('usedBy')),
      // An outlined number is a router that lists it switched off.
      users.length > 1 && users.slice(0, 6).map(id => numberTag(id, model.edges.concat(G.model.edges).some(e => e.from === id && e.to === n.id && e.member?.enabled && e.pending !== 'removed') ? '' : 'muted-user')),
      users.length > 6 && `+${users.length - 6}`)));
  const classes = ['node', n.kind, `state-${n.state}`, number && hue(number)].filter(Boolean);
  if (n.pending) classes.push(`pending-${n.pending}`);
  const el = h('div', {
    class: classes.join(' '), 'data-node': n.id, 'data-router': n.router ? n.name : undefined,
    onpointerenter: e => { if (e.pointerType === 'mouse') spotlight(n.id); },
    onpointerleave: () => spotlight(null),
  }, main);
  // Nothing defines this name: members given to it make it a router.
  if (n.kind === 'model' && !n.providers.length && n.pending !== 'removed') {
    el.classList.add('fixable');
    el.append(h('button', { type: 'button', class: 'node-add', title: T[lang].addMemberTo(n.name), 'aria-label': T[lang].addMemberTo(n.name), onclick: () => pickMember(n.name) }, icon('plus')));
  }
  if (n.kind === 'router' && n.router) {
    el.append(
      h('button', { type: 'button', class: 'node-add', title: T[lang].addMemberTo(n.name), 'aria-label': T[lang].addMemberTo(n.name), onclick: () => pickMember(n.name) }, icon('plus')),
      h('button', {
        type: 'button', class: 'node-menu', title: T[lang].routerActions(n.name), 'aria-label': T[lang].routerActions(n.name), 'aria-haspopup': 'menu',
        onclick: e => openMenu(e.currentTarget, n.name, routerActions(n.name)),
      }, icon('more')));
  }
  // Models and routers can be dragged onto a router; on touch only by the grip.
  if ((n.kind === 'model' && n.providers.length) || (n.kind === 'router' && n.router)) {
    const grip = h('span', { class: 'grip', 'aria-hidden': 'true', title: t('dragHint') }, icon('grip'));
    dragSource(grip, n.name, true);
    dragSource(main, n.name, false);
    el.append(grip);
  }
  return el;
}

/** The height each card needs at its column's width. */
function measure(cards, space) {
  const bench = h('div', { class: 'bench', 'aria-hidden': 'true' }, [...cards.values()]);
  for (const el of cards.values()) el.style.width = `${space.width[G.model.nodes.get(el.dataset.node).kind]}px`;
  document.body.append(bench);
  const least = { router: 64, model: 56, provider: 50 };
  const heights = new Map([...cards].map(([id, el]) => [id, Math.max(least[G.model.nodes.get(id).kind], Math.ceil(el.offsetHeight))]));
  bench.remove();
  return heights;
}

function placeNode(el, box, state) {
  const classes = state.selected ? ' selected' : '';
  const dim = state.lit && (!state.lit.nodes.has(box.id) || state.lane !== null && String(box.lane) !== state.lane) ? ' dim' : '';
  const match = state.q && lower(el.querySelector('.node-name').textContent).includes(state.q) ? ' match' : '';
  // A card about to be removed keeps the look of a pending change.
  const leaving = el.classList.contains('pending-removed');
  const { live, kept } = state.reach[box.lane];
  const idle = !leaving && !live.nodes.has(box.id);
  const off = !leaving && !kept.nodes.has(box.id);
  el.className += `${classes}${dim}${match}${idle ? ' idle' : ''}${off ? ' switched-off' : ''}`;
  el.dataset.box = box.key;
  const main = el.querySelector('.node-main');
  if (off) el.querySelector('.node-meta .dot').remove();
  else el.querySelector('.node-off')?.remove();
  const said = off ? t('offTag') : idle ? t('idle') : '';
  if (said) main.setAttribute('aria-label', `${main.getAttribute('aria-label')}. ${said}`);
  const tab = G.active === box.key ? '0' : '-1';
  el.querySelector('.node-main').dataset.key = `node:${box.key}`;
  el.querySelectorAll('button').forEach(b => b.setAttribute('tabindex', tab));
  const add = el.querySelector('.node-add');
  if (add) add.dataset.key = `add:${box.key}`;
  const menu = el.querySelector('.node-menu');
  if (menu) menu.dataset.key = `menu:${box.key}`;
  Object.assign(el.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
  return el;
}

/** What a connection says next to where it starts; a symbol where words cannot fit. */
function tagText(e) {
  const word = (long, short) => (G.narrow ? short : long);
  if (e.pending === 'removed') return word(t('removing'), '−');
  if (e.pending === 'added') return '+';
  if (e.state === 'loop') return word(t('loop'), '↺');
  if (e.state === 'off') return word(t('offTag'), '‖');
  if (e.state === 'broken') return '✕';
  if (e.state === 'warn') return '!';
  return e.backup ? word(`${t('backup')} ${e.level}`, `${t('backup')[0].toUpperCase()}${e.level}`) : '';
}

const tagWidth = (e, root) => {
  const traffic = trafficWidth(e, root);
  if (traffic) return traffic;
  const text = e.kind === 'member' ? tagText(e) : '';
  return text ? Math.max(18, Math.ceil([...text].length * 6.2) + 10) : 0;
};

function edgesView(model, lit, reach) {
  const marker = name => svg('marker', { id: `arrow-${name}`, viewBox: '0 0 8 8', refX: 7.5, refY: 4, markerWidth: 9, markerHeight: 9, markerUnits: 'userSpaceOnUse', orient: 'auto' },
    svg('path', { d: 'M0 0 8 4 0 8z', class: `arrow ${name}` }));
  const root = svg('svg', { class: 'edges', width: G.layout.width, height: G.layout.height, 'aria-hidden': 'true' },
    svg('defs', {}, Array.from({ length: HUES }, (_, i) => marker(`hue-${i}`)), marker('off')));
  const marks = [];
  const hits = [];
  // Draw what matters last, so it stays on top.
  const weight = e => (lit?.edges.has(e.id) ? 4 : 0) + (e.pending ? 3 : e.state === 'loop' ? 2 : e.state === 'ok' ? 1 : 0);
  for (const l of [...G.layout.links].sort((a, b) => weight(a.edge) - weight(b.edge))) {
    const e = l.edge;
    const chosen = laneOf(G.selected);
    const lane = l.from.lane;
    const top = G.layout.bands[lane]?.root;
    const dim = lit && (!lit.edges.has(e.id) || chosen !== null && String(lane) !== chosen) ? ' dim' : '';
    const number = e.kind === 'member' ? G.numbers.get(e.from) : 0;
    const colour = number ? hue(number) : 'neutral';
    const { live, kept } = reach[lane];
    const off = e.state !== 'removed' && (e.state === 'off' || !kept.nodes.has(e.from)) ? ' switched-off' : '';
    const idle = `${e.state !== 'removed' && !live.edges.has(e.id) ? ' idle' : ''}${off}`;
    const classes = `edge ${colour} ${e.state}${e.backup ? ' backup' : ''}${e.pending ? ` pending-${e.pending}` : ''}${G.selected === e.id ? ' selected' : ''}${dim}${idle}`;
    if (e.pending || G.selected === e.id) root.append(svg('path', { d: l.d, class: `halo ${G.selected === e.id ? `selected ${colour}` : e.pending}${dim}`, 'data-of': e.id, 'data-lane': lane }));
    root.append(trafficWeigh(svg('path', { d: l.d, class: classes, 'data-edge': e.id, 'data-of': e.id, 'data-lane': lane, 'data-link': l.key, 'marker-end': number ? `url(#arrow-${off ? 'off' : colour})` : undefined }), e, top));
    const over = { onpointerenter: ev => { if (ev.pointerType === 'mouse') spotlight(e.id); }, onpointerleave: () => spotlight(null) };
    const counts = trafficMark(l, e, top, `${dim}${idle}`, e.kind === 'member' ? { onclick: () => select(e.id), ...over } : {});
    if (counts) marks.push(counts);
    if (e.kind !== 'member') continue;
    const text = counts ? '' : tagText(e);
    if (text) {
      const width = tagWidth(e, top);
      const x = l.start[0] + 6;
      const y = l.start[1];
      marks.push(svg('g', { class: `tag ${e.state}${e.pending ? ` pending-${e.pending}` : ''}${dim}${idle}`, 'data-of': e.id, 'data-lane': lane, onclick: () => select(e.id), ...over },
        svg('rect', { x, y: y - 8.5, width, height: 17, rx: 8.5 }),
        svg('text', { x: x + width / 2, y: y + 3.8, 'text-anchor': 'middle' }, text)));
    }
    // Where several arrive together, each says which router it comes from.
    if (l.shared) {
      const x = l.end[0] - (G.narrow ? 11 : 16);
      const y = l.end[1];
      marks.push(svg('g', { class: `from ${colour}${dim}${idle}`, 'data-of': e.id, 'data-lane': lane, onclick: () => select(e.id), ...over },
        svg('circle', { cx: x, cy: y, r: l.to.inGap < 16 ? 6 : 7.5 }),
        svg('text', { x, y: y + 3.5, 'text-anchor': 'middle' }, String(number))));
    }
    hits.push(svg('path', { d: l.d, class: 'edge-hit', 'data-hit': e.id, onclick: () => select(e.id), ...over },
      svg('title', {}, `${e.router} → ${e.member.name}: ${edgeText(e)}`)));
  }
  root.append(...hits, ...marks);
  return root;
}

/** One row of the routers panel. */
function routerRow(c, { parent = null, depth = 0, edge = null, again = false, inherited = false, model }) {
  const id = `r:${lower(c.name)}`;
  const r = model.nodes.get(id)?.router;
  const off = edge && !edge.member.enabled;
  const dead = r?.enabled && !r.usable;
  const problem = [r && !r.enabled && t('routerOff'), dead && t(r.members.length ? 'cannotShort' : 'emptyRouter'), r?.in_cycle && t('loop')].filter(Boolean).join(' · ');
  const note = [r && !problem && T[lang].usable(r.usable, r.members.length), off && t('offTag'),
    usersOf(model, id).length > 1 && `⧉ ${t('shared')}`].filter(Boolean).join(' · ');
  const where = parent ? `${parent}>${c.name}` : c.name;
  const grip = h('span', { class: 'grip', 'aria-hidden': 'true' }, icon('grip'));
  dragSource(grip, c.name, true);
  const main = h('button', {
    type: 'button', class: 'item-main', 'data-key': `item:${where}`, title: c.name,
    onclick: () => { if (!dragged) select(id, { open: !G.narrow, middle: true }); },
  }, numberTag(id, 'tile'), h('span', { class: 'item-text' },
    h('span', { class: 'name' }, c.name),
    problem && h('span', { class: 'muted why' }, problem),
    note && h('span', { class: 'muted' }, again ? `${note} ↑` : note)));
  dragSource(main, c.name, false);
  const menu = h('button', {
    type: 'button', class: 'item-menu', 'data-key': `item-menu:${where}`, title: T[lang].routerActions(c.name), 'aria-label': T[lang].routerActions(c.name), 'aria-haspopup': 'menu',
    onclick: e => openMenu(e.currentTarget, c.name, routerActions(c.name, parent)),
  }, icon('more'));
  const li = h('li', { 'data-item': c.name, 'data-parent': parent || undefined, class: `${G.selected === id ? 'current' : ''}${off || inherited || r && !r.enabled ? ' off' : ''}` }, grip, main, menu);
  li.style.paddingLeft = `${Math.min(depth, 4) * 14}px`;
  return li;
}

/** A model a router lists directly, with what can be done to that membership. */
function memberRow(e, { depth, model, inherited }) {
  const m = e.member;
  const several = model.edges.filter(x => x.from === e.from && x.kind === 'member' && x.pending !== 'removed' && lower(x.member.name) === lower(m.name)).length > 1;
  const note = [!m.enabled ? t('offTag') : ['unavailable', 'provider-disabled', 'ignored', 'cannot-answer'].includes(m.status) && statusText(m),
    several && listLabel(m.list), e.pending && t(e.pending === 'added' ? 'isNew' : 'changed')].filter(Boolean).join(' · ');
  const base = { list: m.list, router: e.router, model: m.name };
  const actions = [
    undefinedName(m) && { id: 'define', label: t('defineIt'), run: () => pickMember(m.name) },
    probeAction(e.router, m),
    { id: 'toggle', label: m.enabled ? t('disable') : t('enable'), run: () => stage({ op: 'set_member', ...base, enabled: !m.enabled }) },
    { id: 'replace', label: t('replaceMore'), run: () => replaceMember(e.router, m) },
    { id: 'remove', label: t('remove'), danger: true, run: () => {
      // This row is about to go: leave the keyboard on its router.
      document.querySelector(`#palette li[data-item="${CSS.escape(e.router)}"] .item-main`)?.focus({ preventScroll: true });
      stage({ op: 'remove_member', ...base });
    } },
  ];
  const label = `${e.router} → ${m.name}`;
  const li = h('li', { 'data-model': m.name, 'data-parent': e.router, class: [G.selected === e.id && 'current', (!m.enabled || inherited) && 'off'].filter(Boolean).join(' ') },
    h('span', { class: 'grip blank', 'aria-hidden': 'true' }, icon('grip')),
    h('button', {
      type: 'button', class: 'item-main', 'data-key': `member:${e.id}`, title: m.name,
      onclick: () => {
        select(e.id, { open: !G.narrow });
        const at = G.layout.links.find(l => l.edge.id === e.id);
        if (at) reveal(at.to.key, true);
      },
    }, icon('model'), h('span', { class: 'item-text' }, h('span', { class: 'name' }, m.name), note && h('span', { class: 'muted' }, note))),
    h('button', {
      type: 'button', class: 'item-menu', 'data-key': `member-menu:${e.id}`, title: T[lang].routerActions(label), 'aria-label': T[lang].routerActions(label), 'aria-haspopup': 'menu',
      onclick: ev => openMenu(ev.currentTarget, label, actions.filter(Boolean)),
    }, icon('more')));
  li.style.paddingLeft = `${Math.min(depth, 4) * 14}px`;
  return li;
}

/** Top routers with what is inside each; a router's contents are listed only once. */
function routerTree(model) {
  const rows = [];
  const opened = new Set();
  const visit = (id, depth, parent, edge, path, inherited = false) => {
    const n = model.nodes.get(id);
    if (!n?.router) return;
    const again = opened.has(id) || path.has(id);
    rows.push(routerRow({ name: n.name }, { parent, depth, edge, again, inherited, model }));
    const off = inherited || !!edge && !edge.member.enabled;
    if (again) return;
    opened.add(id);
    for (const e of model.edges) {
      if (e.from !== id || e.kind !== 'member' || e.pending === 'removed') continue;
      if (e.member.router) visit(e.to, depth + 1, n.name, e, new Set([...path, id]), off);
      else rows.push(memberRow(e, { depth: depth + 1, model, inherited: off }));
    }
  };
  rootsOf(model).forEach(id => visit(id, 0, null, null, new Set()));
  return rows;
}

function paletteItems() {
  const model = G.model;
  const q = lower(G.query.trim());
  const all = candidates().filter(c => lower(c.name).includes(q));
  const selected = G.selected?.startsWith('r:') && preview.view.routers.find(r => `r:${lower(r.name)}` === G.selected);
  const item = c => {
    const label = selected ? T[lang].addTo(selected.name) : T[lang].addSome(c.name);
    const node = [...(G.model?.nodes.keys() || [])].find(id => id.startsWith(`m:${lower(c.name)}|`));
    const grip = h('span', { class: 'grip', 'aria-hidden': 'true' }, icon('grip'));
    dragSource(grip, c.name, true);
    const main = h('button', {
      type: 'button', class: 'item-main', 'data-key': `item:${c.name}`, title: c.name,
      onclick: () => { if (!dragged) node ? select(node, { open: !G.narrow, middle: true }) : addName(c.name); },
    }, icon('model'), h('span', { class: 'item-text' },
      h('span', { class: 'name' }, c.name),
      h('span', { class: 'muted' }, [...c.sources].join(', '))));
    dragSource(main, c.name, false);
    const current = !!node && node === G.selected;
    return h('li', { 'data-item': c.name, class: current ? 'current' : undefined }, grip, main,
      h('button', { type: 'button', class: 'item-add', 'data-key': `item-add:${c.name}`, title: label, 'aria-label': `${label}: ${c.name}`, onclick: () => addName(c.name) }, icon('plus')));
  };
  const section = (title, count, rows) => rows.length ? [h('h3', {}, `${title} `, h('span', { class: 'count' }, String(count))), h('ul', {}, rows)] : [];
  const routers = all.filter(c => c.router);
  const models = all.filter(c => !c.router);
  // A search shows the matches flat; otherwise the panel shows what is inside what.
  const rows = q ? routers.map(c => routerRow(c, { model })) : routerTree(model);
  return [
    ...section(t('yourRouters'), routers.length, rows),
    ...section(t('availableModels'), models.length, models.slice(0, 120).map(item)),
    models.length > 120 && h('p', { class: 'hint' }, T[lang].more(models.length - 120)),
    !all.length && h('p', { class: 'hint' }, t('noMatch')),
  ].flat().filter(Boolean);
}

function highlight() {
  const q = lower(G.query.trim());
  for (const el of document.querySelectorAll('.world .node')) {
    el.classList.toggle('match', !!q && lower(el.querySelector('.node-name').textContent).includes(q));
  }
}

function palette() {
  const items = h('div', { class: 'items' }, paletteItems());
  const search = h('input', {
    type: 'search', id: 'palette-search', 'data-key': 'search', value: G.query, placeholder: t('find'), 'aria-label': t('find'), autocomplete: 'off',
    oninput: e => { G.query = e.target.value; items.replaceChildren(...paletteItems()); highlight(); },
    onkeydown: e => {
      if (e.key !== 'Enter' || !G.query) return;
      const q = lower(G.query.trim());
      const named = [...G.model.nodes.keys()].filter(id => !id.startsWith('p:')).map(id => [id, id.slice(2).split('|')[0]]);
      const hit = (named.find(([, name]) => name === q) || named.find(([, name]) => name.includes(q)))?.[0];
      if (hit) select(hit, { middle: true, open: false });
    },
  });
  return h('aside', { class: 'panel', id: 'palette', 'aria-label': t('palette') },
    h('div', { class: 'panel-head' },
      h('button', { type: 'button', class: 'sheet-close', 'aria-label': t('close'), onclick: () => { G.sheet = null; render(); } }, icon('close'))),
    search,
    h('p', { class: 'hint' }, t('panelHint')), items);
}

/* ---- inspector ---- */

const chip = (kind, text) => h('span', { class: `badge ${kind}` }, text);
const nodeLink = (id, name, extra) => h('button', { type: 'button', class: 'link', 'data-key': `link:${id}`, onclick: () => select(id, { middle: true }) }, name, extra);

function memberActions(router, m) {
  const base = { list: m.list, router, model: m.name };
  return h('span', { class: 'row actions' },
    probeButton(router, m, { class: 'small', 'data-key': `test:${memberId(router, m)}` }),
    h('button', { type: 'button', class: 'small act-member-toggle', 'data-key': `toggle:${memberId(router, m)}`, onclick: () => stage({ op: 'set_member', ...base, enabled: !m.enabled }) }, m.enabled ? t('disable') : t('enable')),
    h('button', { type: 'button', class: 'small act-member-replace', 'data-key': `replace:${memberId(router, m)}`, onclick: () => replaceMember(router, m) }, t('replaceMore')),
    h('button', { type: 'button', class: 'small danger act-member-remove', 'data-key': `remove:${memberId(router, m)}`, onclick: () => stage({ op: 'remove_member', ...base }) }, t('remove')));
}

function inspectRouter(n, model) {
  const r = n.router;
  if (!r) return [h('h2', {}, n.name), h('p', {}, t('toDelete'))];
  const state = !r.enabled ? chip('router-disabled', t('routerOff')) : !r.usable ? chip('no-usable', t(r.members.length ? 'cannot' : 'emptyRouter')) : chip('ok', T[lang].usable(r.usable, r.members.length));
  const parents = model.edges.filter(e => e.to === n.id && e.kind === 'member' && e.from !== n.id && e.pending !== 'removed');
  const order = tiers(r, preview.view);
  const staged = (router, m) => {
    const pending = model.edges.find(e => e.id === memberId(router, m))?.pending;
    return pending && chip('pending', t(pending === 'added' ? 'isNew' : 'changed'));
  };
  const leaving = model.edges.filter(e => e.pending === 'removed' && e.from === n.id);
  const lists = [...new Map(r.members.map(m => [listId(m.list), m.list])).values()];
  return [
    h('p', { class: 'kicker' }, numberTag(n.id), ' ', t(parents.length ? 'nestedRouter' : 'topRouter')),
    h('h2', { tabindex: '-1' }, r.name),
    h('p', { class: 'row' }, state, r.in_cycle && chip('cycle', t('loop'))),
    r.enabled && !r.usable && h('p', { class: 'alert' }, `${t('cannot')}: ${reasonText(r.reason)}.`),
    h('div', { class: 'row router-add' },
      h('button', { type: 'button', class: 'primary act-add', 'data-key': 'act-add', onclick: () => pickMember(r.name) }, t('addMember')),
      h('button', { type: 'button', class: 'act-nested', 'data-key': 'act-nested', title: t('menuNested'), onclick: () => newNested(r.name) }, t('nestedShort')),
      h('button', { type: 'button', class: 'act-existing', 'data-key': 'act-existing', title: t('menuExisting'), onclick: () => addExisting(r.name) }, t('existingShort'))),
    h('div', { class: 'row' },
      probeButton(r.name, null, { 'data-key': 'act-test' }),
      r.members.length > 0 && h('button', { type: 'button', class: 'act-toggle', 'data-key': 'act-toggle', onclick: () => stage({ op: 'set_router', router: r.name, enabled: !r.enabled }) }, r.enabled ? t('disable') : t('enable')),
      h('button', { type: 'button', class: 'act-rename', 'data-key': 'act-rename', onclick: () => renameRouter(r.name) }, t('rename')),
      h('button', { type: 'button', class: 'danger act-delete', 'data-key': 'act-delete', onclick: () => deleteRouter(r.name) }, t('del'))),
    parents.length > 0 && h('section', { class: 'parents' }, h('h3', {}, t('insideOf')),
      h('ul', {}, parents.map(e => h('li', { class: 'row', 'data-parent': e.router }, numberTag(e.from), nodeLink(e.from, e.router),
        e.member.enabled ? null : chip('disabled', t('offTag')),
        h('button', { type: 'button', class: 'small danger act-leave', 'data-key': `leave:${e.id}`, onclick: () => stage({ op: 'remove_member', list: e.member.list, router: e.router, model: e.member.name }) }, t('remove')))))),
    levelsSummary(r),
    h('p', { class: 'hint' }, t('pool')),
    ...lists.map(list => {
      const members = r.members.filter(m => listId(m.list) === listId(list));
      const used = members.find(m => inOrder(preview.view, m));
      const tier = used ? order.indexOf(used.priority) : -1;
      return h('section', { class: 'tier' },
        h('h3', {}, listLabel(list), order.length > 1 && list.kind === 'compat' && ` · ${t('priority').toLowerCase()} ${groupOf(list).priority}`, tier > 0 && chip('backup', T[lang].backupN(tier))),
        tier > 0 && h('p', { class: 'hint' }, t('backupHint')),
        h('ul', {}, members.map(m => h('li', { 'data-member': m.name, class: m.enabled ? '' : 'off' },
          h('div', { class: 'row' },
            nodeLink(m.router ? `r:${lower(m.name)}` : `m:${lower(m.name)}|${providersOf(m).join()}`, m.name),
            chip(m.status, m.status === 'cannot-answer' ? t('cannot') : T[lang].st[m.status]),
            staged(r.name, m)),
          m.status === 'cannot-answer' && h('p', { class: 'hint' }, reasonText(m.reason)),
          trafficNote(r.name, m),
          memberActions(r.name, m)))));
    }),
    leaving.length > 0 && h('section', { class: 'tier' }, h('h3', {}, t('toDelete')),
      h('ul', {}, leaving.map(e => h('li', { class: 'off', 'data-leaving': e.member.name },
        h('div', { class: 'row' }, h('span', { class: 'name' }, e.member.name), h('span', { class: 'muted' }, listLabel(e.member.list))))))),
  ];
}

function inspectEdge(model, edge) {
  const m = edge.member;
  return [
    h('p', { class: 'kicker' }, t('members')),
    h('h2', { tabindex: '-1' }, nodeLink(edge.from, edge.router), ' → ', nodeLink(edge.to, m.name)),
    h('p', {}, chip(edge.state === 'loop' ? 'cycle' : m.status, edgeText(edge))),
    m.status === 'cannot-answer' && h('p', { class: 'alert' }, `${t('cannot')}: ${reasonText(m.reason)}.`),
    h('p', { class: 'muted' }, `${t('storedIn')}: ${listLabel(m.list)}`),
    trafficNote(edge.router, m),
    edge.backup && h('p', { class: 'hint' }, t('backupHint')),
    edge.pending !== 'removed' && memberActions(edge.router, m),
  ];
}

function inspectOther(model, n) {
  const routers = model.edges.filter(e => e.kind === 'member' && e.to === n.id);
  if (n.kind === 'model') {
    return [
      h('p', { class: 'kicker' }, t('kindModel')),
      h('h2', { tabindex: '-1' }, n.name),
      h('h3', {}, t('servedBy')),
      n.providers.length ? h('ul', {}, n.providers.map(l => h('li', {}, nodeLink(`p:${l}`, l)))) : h('p', { class: 'alert' }, t('nobody')),
      Live.model(n),
      !n.providers.length && h('button', { type: 'button', class: 'primary act-define', 'data-key': 'act-define', onclick: () => pickMember(n.name) }, t('defineIt')),
      h('h3', {}, t('usedBy')),
      h('ul', {}, routers.map(e => h('li', { class: 'row' }, numberTag(e.from), nodeLink(e.from, e.router), chip(e.member.status, edgeText(e))))),
      h('button', { type: 'button', class: 'act-add-to', 'data-key': 'act-add-to', onclick: () => addName(n.name, true) }, T[lang].addSome(n.name)),
    ];
  }
  const models = model.edges.filter(e => e.to === n.id).map(e => model.nodes.get(e.from));
  const group = n.type === 'group' && preview.view.groups.find(g => g.index === n.group);
  return [
    h('p', { class: 'kicker' }, t(n.type === 'login' ? 'loginNode' : n.type === 'key' ? 'keyNode' : 'groupNode')),
    h('h2', { tabindex: '-1' }, n.name),
    h('p', { class: 'muted' }, nodeMeta(n)),
    Live.provider(n),
    group && groupCard(group),
    h('h3', {}, t('models')),
    h('ul', {}, models.map(m => h('li', {}, nodeLink(m.id, m.name)))),
  ];
}

/** What breaks requests first, then what merely deserves a look. */
const SEVERITY = ['cycle', 'go-drops', 'empty', 'no-usable', 'cannot-answer', 'unavailable', 'self-key', 'provider-disabled', 'ignored', 'router-disabled', 'shadows-model', 'disabled', 'single'];
const bySeverity = list => [...list].sort((a, b) => SEVERITY.indexOf(a.code) - SEVERITY.indexOf(b.code));

function inspectNothing() {
  const view = preview.view;
  const s = view.settings;
  return [
    h('p', { class: 'kicker' }, t('overview')),
    h('h2', { tabindex: '-1' }, T[lang].problems(view.warnings.length)),
    view.warnings.length ? warningList(bySeverity(view.warnings), w => select(`r:${lower(w.router)}`, { middle: true }))
      : h('p', { class: 'muted' }, t('noWarnings')),
    Live.overview(G.model.nodes, id => select(id, { middle: true })),
    h('h3', {}, t('groups')),
    h('p', { class: 'hint' }, t('priorityHint')),
    ...view.groups.map(groupCard),
    newGroupEntry(),
    h('h3', {}, t('routing')),
    h('p', { class: 'muted' }, `${t('strategy')}: ${s.strategy} · ${t('affinity')}: ${s.session_affinity ? t('yes') : t('no')}`),
    h('p', { class: 'hint' }, t('routingHint')),
  ];
}

const newGroupEntry = () => h('details', { class: 'add', 'data-key': 'new-group' }, h('summary', {}, t('newGroup')), newGroupForm());

function inspector(model) {
  const edge = G.selected?.startsWith('e:') && model.edges.find(e => e.id === G.selected);
  const n = model.nodes.get(G.selected);
  const body = edge ? inspectEdge(model, edge) : n?.kind === 'router' ? inspectRouter(n, model) : n ? inspectOther(model, n) : inspectNothing();
  return h('aside', { class: 'panel', id: 'inspector', 'aria-label': t('details') },
    h('button', { type: 'button', class: 'sheet-close', 'aria-label': t('close'), onclick: () => { G.sheet = null; render(); } }, icon('close')),
    body.filter(Boolean), (edge || n) && newGroupEntry());
}

function legend() {
  const row = (cls, text) => h('li', {}, svg('svg', { viewBox: '0 0 34 10', class: 'swatch', 'aria-hidden': 'true' },
    cls.includes('pending') ? svg('path', { d: 'M2 5h30', class: 'halo added' }) : null, svg('path', { d: 'M2 5h30', class: `edge ${cls}` })), text);
  const box = h('details', { class: 'legend', open: G.legend }, h('summary', {}, t('legend')), h('p', {}, t('colourHint')), h('ul', {},
    row('ok', t('lReady')), row('ok backup', t('lBackup')), row('off idle switched-off', t('lOff')), row('broken', t('lBroken')),
    row('warn', t('lWarn')), row('loop', t('lLoop')), row('ok idle', t('lIdle')), row('ok pending-added', t('lPending')), trafficLegend()));
  box.addEventListener('toggle', () => { G.legend = box.open; });
  return box;
}

/** Lanes per top router read best, until repeating shared nodes would make the page endless. */
function grouped(model) {
  if (G.arrangement) return G.arrangement === 'grouped';
  const lanes = lanesOf(model, true);
  return lanes.reduce((n, l) => n + l.nodes.length, 0) <= 250;
}

function arrange(name) {
  G.arrangement = name;
  store.set(localStorage, 'rs-layout', name);
  G.fitted = false;
  render();
}

function renderGraph() {
  const narrow = narrowNow();
  if (narrow !== G.narrow) { G.narrow = narrow; G.fitted = false; }
  const full = graphModel();
  G.model = full;
  G.numbers = numberRouters(full);
  if (G.selected && !full.nodes.has(G.selected) && !full.edges.some(e => e.id === G.selected)) G.selected = null;
  const lit = related(full, G.selected);
  let model = full;
  if (G.isolate && lit) {
    model = {
      nodes: new Map([...full.nodes].filter(([id]) => lit.nodes.has(id))),
      edges: full.edges.filter(e => lit.edges.has(e.id) || e.kind === 'serves' && lit.nodes.has(e.from)),
    };
  }
  const lanesMode = grouped(full);
  const lanes = lanesOf(model, lanesMode, Traffic.direct);
  const times = new Map();
  // A lane for direct calls repeats what is drawn above: that shares nothing.
  for (const lane of lanes) if (!Traffic.direct.has(lane.root)) for (const id of lane.nodes) times.set(id, (times.get(id) || 0) + 1);
  const reach = reachIn(full, lanes);
  // A lane for direct calls repeats what is drawn above; it switches nothing off.
  const offAnywhere = id => lanes.some((lane, i) => !Traffic.direct.has(lane.root) && lane.nodes.includes(id) && !reach[i].kept.nodes.has(id));
  const about = id => {
    const n = model.nodes.get(id);
    return { users: n.kind === 'provider' ? [] : usersOf(full, id), repeated: n.kind !== 'provider' && times.get(id) > 1, off: offAnywhere(id) };
  };
  const cards = new Map([...model.nodes].map(([id, n]) => [id, nodeView(model, n, about(id))]));
  const space = narrow ? SPACE.narrow : SPACE.wide;
  G.layout = layout(model, lanes, measure(cards, space), tagWidth, narrow, trafficRoom());
  const boxes = G.layout.columns.flatMap(c => c.filter(b => !b.dummy).sort((a, b) => a.y - b.y));
  if (!G.layout.boxes.has(G.active)) G.active = boxes[0]?.key || null;
  const q = lower(G.query.trim());

  const used = new Set();
  const world = h('div', { class: 'world' },
    G.layout.grouped && G.layout.bands.map(band => {
      const el = h('div', { class: `lane ${hue(G.numbers.get(band.root))}${Traffic.direct.has(band.root) ? ' direct' : ''}`, 'data-lane': band.root, 'aria-hidden': 'true' });
      Object.assign(el.style, { top: `${band.y}px`, height: `${band.h}px`, width: `${G.layout.width}px` });
      return el;
    }),
    edgesView(model, lit, reach),
    ...(model.nodes.size ? G.layout.heads.map(head => {
      const el = h('span', { class: 'column-head' }, t(head.rank), head.rank === 'servedBy' && Live.when());
      el.style.left = `${head.x}px`;
      return el;
    }) : []),
    // Keyboard order follows the columns, then top to bottom.
    ...boxes.map(box => {
      // Each repeat of a shared node is its own element.
      const el = used.has(box.id) ? nodeView(model, model.nodes.get(box.id), about(box.id)) : cards.get(box.id);
      used.add(box.id);
      return placeNode(el, box, { selected: G.selected === box.id, lit: G.isolate ? null : lit, lane: laneOf(G.selected), q, reach });
    }));
  world.style.width = `${G.layout.width}px`;
  world.style.height = `${G.layout.height}px`;

  const tool = (id, label, body, onclick, extra = {}) => h('button', { type: 'button', id, 'data-key': id, title: label, 'aria-label': label, onclick, ...extra }, body);
  const arrangement = (name, label) => h('button', { type: 'button', id: `arrange-${name}`, 'data-key': `arrange-${name}`, 'aria-pressed': String((name === 'grouped') === lanesMode), onclick: () => arrange(name) }, t(label));
  const canvas = h('div', { class: 'canvas', id: 'canvas', tabindex: '0', role: 'group', 'aria-label': t('canvas'), 'data-key': 'canvas' },
    world,
    !model.nodes.size && h('div', { class: 'empty' }, h('p', {}, t('emptyGraph')), h('p', { class: 'hint' }, t('pool'))),
    h('div', { class: 'canvas-tools' },
      h('button', { type: 'button', class: 'primary', id: 'graph-new', 'data-key': 'graph-new', 'aria-label': t('newRouter'), onclick: () => pickMember(null) },
        icon('plus'), t(narrow ? 'newShort' : 'newRouter')),
      narrow && tool('show-palette', t('routers'), t('routers'), () => { G.sheet = 'palette'; render(); }),
      narrow && tool('show-inspector', t('details'), inspectorLabel(), () => { G.sheet = 'inspector'; render(); }),
      h('span', { class: 'spacer' }),
      G.selected && tool('isolate', t('isolateHint'), t('isolate'), () => {
        G.isolate = !G.isolate;
        G.fitted = false;
        render();
        reveal(G.selected);
      }, { 'aria-pressed': String(G.isolate) }),
      h('span', { class: 'zoom' },
        tool('zoom-out', t('zoomOut'), icon('minus'), () => zoomCentre(1 / 1.2)),
        h('span', { id: 'zoom-level' }),
        tool('zoom-in', t('zoomIn'), icon('plus'), () => zoomCentre(1.2)),
        tool('zoom-fit', t('fit'), t('fit'), () => fit(true)))),
    model.nodes.size > 0 && h('div', { class: 'arrangement', role: 'group', 'aria-label': t('layoutLabel') },
      arrangement('grouped', 'grouped'), arrangement('combined', 'combined')),
    legend());
  panAndZoom(canvas);

  const scrolls = ['#palette .items', '#inspector'].map(at => [at, document.querySelector(at)?.scrollTop || 0]);
  $('app').replaceChildren(h('div', { class: 'studio', 'data-sheet': G.sheet || undefined }, palette(), canvas, inspector(full)));
  for (const [at, top] of scrolls) document.querySelector(at).scrollTop = top;
  // A selection adds a tool; if that adds a row, the drawing moves down with it.
  const room = toolsRoom(canvas);
  if (!G.fitted) { fit(); G.fitted = true; } else {
    G.y += room - (G.room || room);
    transform();
  }
  G.room = room;
  // A change moves things: keep what was being edited on screen.
  if (G.ops !== ops.length && G.selected) reveal(G.selected);
  G.ops = ops.length;
}

const inspectorLabel = () => (G.selected ? t('details') : T[lang].problems(preview.view.warnings.length));

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.defaultPrevented || !preview || tab !== 'graph' || $('dialog').open) return;
  // In a field, Escape belongs to the field.
  if (document.body.classList.contains('dragging') || e.target.closest?.('input, select, textarea')) return;
  if (G.selected || G.sheet) { G.sheet = null; select(null); }
});

let resizing = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizing);
  resizing = setTimeout(() => {
    if (preview && tab === 'graph' && narrowNow() !== G.narrow) render();
  }, 150);
});

render();
if (key) run(load);
