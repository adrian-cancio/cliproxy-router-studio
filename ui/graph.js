'use strict';
/* The graph view: routers -> members -> who serves them. It draws the preview the
   plugin computed and stages the same operations as the list view. */

Object.assign(T.en, {
  find: 'Search names', newShort: 'Router', palette: 'Add from', details: 'Details', close: 'Close',
  models: 'Models', servedBy: 'Served by', fit: 'Fit', zoomIn: 'Zoom in', zoomOut: 'Zoom out',
  isolate: 'Only this', isolateHint: 'Show only what is connected to the selection',
  canvas: 'Router graph. Arrows pan, plus and minus zoom, 0 fits. Tab reaches the nodes; arrows move between them.',
  addTo: n => `Add to ${n}`, addSome: n => `Add ${n} to a router`, addMemberTo: n => `Add a member to ${n}`,
  chooseRouter: 'Choose a router', noMatch: 'Nothing matches.', more: n => `${n} more; refine the search.`,
  dragHint: 'Drag onto a router, or use +.', already: (m, r) => `${m} cannot be added to ${r}: it is already there, or no list accepts it.`,
  added: (m, r, w) => `Staged: add ${m} to ${r} (${w}). Nothing is saved until you apply.`, makesLoop: ' This creates a loop.', offTag: 'off', removing: 'removing',
  usedBy: 'Used by', accounts: (n, off) => (off ? `${off} of ${n} ${n === 1 ? 'account' : 'accounts'} disabled` : `${n} ${n === 1 ? 'account' : 'accounts'}`), noAccounts: 'no account',
  apiKey: 'API key', loginNode: 'account login', groupNode: 'provider', keyNode: 'API key',
  kindRouter: 'router', kindModel: 'model', cannotShort: 'cannot answer', exists: n => `${n} already exists`, overview: 'Overview', problems: n => (n === 1 ? '1 problem' : `${n} problems`), nested: 'Nested routers',
  backup: 'backup', backupHint: 'Used only when every higher-priority group for this router cannot answer.',
  loop: 'loop', cannot: 'cannot answer', isNew: 'new', toDelete: 'to be removed', changed: 'changed',
  legend: 'Legend', lReady: 'ready', lBackup: 'backup tier', lOff: 'disabled by you', lBroken: 'cannot answer', lWarn: 'provider off', lLoop: 'loop', lPending: 'pending change',
  stepBack: 'Undo step', graph: 'Graph', list: 'List', views: 'View',
  storedIn: 'Stored in', pool: 'Members rotate in turn; there is no order or weight inside a router.',
  emptyGraph: 'No routers yet. Create the first one.', nobody: 'nothing serves it',
});
Object.assign(T.es, {
  find: 'Buscar nombres', newShort: 'Router', palette: 'Añadir desde', details: 'Detalles', close: 'Cerrar',
  models: 'Modelos', servedBy: 'Lo sirve', fit: 'Ajustar', zoomIn: 'Acercar', zoomOut: 'Alejar',
  isolate: 'Solo esto', isolateHint: 'Mostrar solo lo conectado con la selección',
  canvas: 'Grafo de routers. Las flechas desplazan, más y menos hacen zoom, 0 ajusta. Tab llega a los nodos; las flechas pasan de uno a otro.',
  addTo: n => `Añadir a ${n}`, addSome: n => `Añadir ${n} a un router`, addMemberTo: n => `Añadir un miembro a ${n}`,
  chooseRouter: 'Elige un router', noMatch: 'No hay coincidencias.', more: n => `${n} más; afina la búsqueda.`,
  dragHint: 'Arrastra sobre un router, o usa +.', already: (m, r) => `${m} no se puede añadir a ${r}: ya está, o ninguna lista lo admite.`,
  added: (m, r, w) => `Pendiente: añadir ${m} a ${r} (${w}). No se guarda nada hasta aplicar.`, makesLoop: ' Esto crea un bucle.', offTag: 'apagado', removing: 'se quita',
  usedBy: 'Lo usan', accounts: (n, off) => (off ? `${off} de ${n} ${n === 1 ? 'cuenta desactivada' : 'cuentas desactivadas'}` : `${n} ${n === 1 ? 'cuenta' : 'cuentas'}`), noAccounts: 'sin cuenta',
  apiKey: 'clave API', loginNode: 'cuenta', groupNode: 'proveedor', keyNode: 'clave API',
  kindRouter: 'router', kindModel: 'modelo', cannotShort: 'sin respuesta', exists: n => `${n} ya existe`, overview: 'Resumen', problems: n => (n === 1 ? '1 problema' : `${n} problemas`), nested: 'Routers anidados',
  backup: 'reserva', backupHint: 'Solo se usa cuando ningún grupo con más prioridad de este router puede responder.',
  loop: 'bucle', cannot: 'no puede responder', isNew: 'nuevo', toDelete: 'se quitará', changed: 'cambiado',
  legend: 'Leyenda', lReady: 'listo', lBackup: 'nivel de reserva', lOff: 'desactivado por ti', lBroken: 'no puede responder', lWarn: 'proveedor apagado', lLoop: 'bucle', lPending: 'cambio pendiente',
  stepBack: 'Deshacer paso', graph: 'Grafo', list: 'Lista', views: 'Vista',
  storedIn: 'Se guarda en', pool: 'Los miembros rotan por turnos; dentro de un router no hay orden ni peso.',
  emptyGraph: 'Aún no hay routers. Crea el primero.', nobody: 'nadie lo sirve',
});

const G = {
  x: 0, y: 0, z: 1, fitted: false, narrow: false, query: '', selected: null, isolate: false,
  sheet: null, active: null, layout: null, legend: false,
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
  close: 'M4 4l8 8M12 4l-8 8',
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

/** Lower-priority compat groups of a router are its backup tiers. */
function tiers(router, view) {
  const groups = router.members.filter(m => m.enabled && m.list.kind === 'compat' && !view.groups[m.list.group].disabled);
  return [...new Set(groups.map(m => m.priority))].sort((a, b) => b - a);
}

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
      before.set(memberId(renamed(r.name), { ...m, name: target }), { router: r, m: { ...m, name: target } });
    }
  }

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
    const old = before.get(id);
    const edge = { id, from: from.id, to: to.id, kind: 'member', member: m, router: from.name, state: 'ok', backup: false, pending: null };
    if (ghost) Object.assign(edge, { state: 'removed', pending: 'removed' });
    else {
      const r = byName.get(lower(from.name));
      if (!m.enabled) edge.state = 'off';
      else if (m.router && (m.status === 'router' || m.reason === 'loop') && leadsTo(byName, lower(m.name), lower(from.name))) edge.state = 'loop';
      else if (m.router && lower(m.name) === lower(from.name)) edge.state = 'loop';
      else if (m.status === 'provider-disabled' || m.status === 'ignored') edge.state = 'warn';
      else if (m.status === 'unavailable' || m.status === 'cannot-answer') edge.state = 'broken';
      edge.backup = m.enabled && m.list.kind === 'compat' && tiers(r, view).indexOf(m.priority) > 0;
      if (ops.length) edge.pending = !old ? 'added' : old.m.enabled !== m.enabled || old.m.priority !== m.priority || old.m.status !== m.status ? 'changed' : null;
    }
    edges.push(edge);
  };
  view.routers.forEach(r => routerNodeOf(r.name));
  for (const r of view.routers) r.members.forEach(m => addMember(r.name, m, false));
  if (ops.length) {
    const now = new Set(edges.map(e => e.id));
    for (const [id, { router, m }] of before) {
      if (!now.has(id)) addMember(byName.get(renamed(router.name))?.name || router.name, m, true);
    }
  }
  return { nodes, edges };
}

function routerState(r) {
  if (!r.enabled) return 'off';
  if (r.in_cycle) return 'loop';
  return r.usable ? 'ok' : 'dead';
}

/** Ids reachable from `id` in one direction, `id` included. */
function walk(edges, id, down) {
  const seen = new Set([id]);
  const queue = [id];
  while (queue.length) {
    const at = queue.pop();
    for (const e of edges) {
      const [a, b] = down ? [e.from, e.to] : [e.to, e.from];
      if (a === at && !seen.has(b)) { seen.add(b); queue.push(b); }
    }
  }
  return seen;
}

function related(model, selected) {
  if (!selected) return null;
  const edge = selected.startsWith('e:') && model.edges.find(e => e.id === selected);
  const ids = edge ? [edge.from, edge.to] : [selected];
  if (!model.nodes.has(ids[0])) return null;
  const out = new Set();
  walk(model.edges, ids[0], false).forEach(i => out.add(i));
  walk(model.edges, ids[edge ? 1 : 0], true).forEach(i => out.add(i));
  return out;
}

/* ---- layout: columns by nesting depth, then models, then providers ---- */

/** Put ordered boxes as close as possible to their wanted centres without overlap. */
function place(column, gap) {
  const blocks = [];
  let offset = 0;
  for (const v of column) {
    let block = { sum: v.want - v.h / 2 - offset, n: 1, items: [[v, offset]] };
    offset += v.h + gap;
    while (blocks.length && blocks.at(-1).sum / blocks.at(-1).n >= block.sum / block.n) {
      const prev = blocks.pop();
      block = { sum: prev.sum + block.sum, n: prev.n + block.n, items: [...prev.items, ...block.items] };
    }
    blocks.push(block);
  }
  for (const b of blocks) for (const [v, off] of b.items) v.y = b.sum / b.n + off;
}

function layout(model, narrow) {
  // Columns: routers by depth, then models, then who serves them.
  const widths = narrow ? { router: 140, model: 136, provider: 128 } : { router: 198, model: 188, provider: 164 };
  const GX = narrow ? 28 : 78;
  const GY = narrow ? 14 : 18;
  const height = { router: 70, model: 58, provider: 52, dummy: 12 };
  const all = [...model.nodes.values()];
  const routers = all.filter(n => n.kind === 'router');
  const isRouter = id => id.startsWith('r:');

  // Depth first over router-to-router edges; an edge into the current path closes a loop.
  const children = new Map(routers.map(r => [r.id, []]));
  const incoming = new Set();
  for (const e of model.edges) {
    if (e.kind === 'member' && isRouter(e.to)) {
      children.get(e.from).push(e);
      if (e.from !== e.to) incoming.add(e.to);
    }
  }
  const state = new Map();
  const order = [];
  const back = new Set();
  const visit = id => {
    state.set(id, 1);
    for (const e of children.get(id)) {
      if (state.get(e.to) === 1) back.add(e.id);
      else if (!state.has(e.to)) visit(e.to);
    }
    state.set(id, 2);
    order.unshift(id);
  };
  [...routers.filter(r => !incoming.has(r.id)), ...routers].forEach(r => state.has(r.id) || visit(r.id));
  const depth = new Map(routers.map(r => [r.id, 0]));
  for (const id of order) {
    for (const e of children.get(id)) {
      if (!back.has(e.id)) depth.set(e.to, Math.max(depth.get(e.to), depth.get(id) + 1));
    }
  }
  const deepest = Math.max(0, ...depth.values());
  const rankOf = n => (n.kind === 'router' ? depth.get(n.id) : n.kind === 'model' ? deepest + 1 : deepest + 2);
  const columns = Array.from({ length: deepest + 3 }, () => []);
  const boxes = new Map();
  const box = (id, rank, kind) => {
    const v = { id, rank, h: height[kind], in: [], out: [], dummy: kind === 'dummy' };
    boxes.set(id, v);
    columns[rank].push(v);
    return v;
  };
  // Insert in the order a reader meets them, so related boxes start close together.
  const added = new Set();
  const out = new Map();
  for (const e of model.edges) out.set(e.from, [...(out.get(e.from) || []), e]);
  const insert = id => {
    if (added.has(id)) return;
    added.add(id);
    const n = model.nodes.get(id);
    box(id, rankOf(n), n.kind);
    (out.get(id) || []).forEach(e => insert(e.to));
  };
  [...routers.filter(r => !incoming.has(r.id)), ...routers, ...all].forEach(n => insert(n.id));

  const chains = new Map();
  for (const e of model.edges) {
    const a = boxes.get(e.from);
    const b = boxes.get(e.to);
    if (back.has(e.id) || b.rank <= a.rank) continue;
    let prev = a;
    const chain = [];
    for (let rank = a.rank + 1; rank < b.rank; rank++) {
      const dummy = box(`${e.id}@${rank}`, rank, 'dummy');
      chain.push(dummy);
      prev.out.push(dummy);
      dummy.in.push(prev);
      prev = dummy;
    }
    prev.out.push(b);
    b.in.push(prev);
    chains.set(e.id, chain);
  }

  const index = () => columns.forEach(c => c.forEach((v, i) => { v.i = i; }));
  index();
  for (let pass = 0; pass < 4; pass++) {
    for (const side of ['in', 'out']) {
      const sweep = side === 'in' ? columns.slice(1) : columns.slice(0, -1).reverse();
      for (const column of sweep) {
        for (const v of column) v.bary = v[side].length ? v[side].reduce((s, u) => s + u.i, 0) / v[side].length : v.i;
        column.sort((a, b) => a.bary - b.bary || a.i - b.i);
        index();
      }
    }
  }
  for (const column of columns) {
    let y = 0;
    for (const v of column) { v.y = y; y += v.h + GY; }
  }
  const centre = v => v.y + v.h / 2;
  for (let pass = 0; pass < 6; pass++) {
    const forward = pass % 2 === 0;
    for (const column of forward ? columns.slice(1) : columns.slice(0, -1).reverse()) {
      for (const v of column) {
        const near = forward ? v.in : v.out;
        v.want = near.length ? near.reduce((s, u) => s + centre(u), 0) / near.length : centre(v);
      }
      place(column, GY);
    }
  }
  const top = Math.min(0, ...[...boxes.values()].map(v => v.y));
  const HEAD = 34;
  const colW = columns.map((_, rank) => widths[rank <= deepest ? 'router' : rank === deepest + 1 ? 'model' : 'provider']);
  // A loop's way back bulges past its columns.
  const margin = back.size ? Math.round(GX * 0.7) : narrow ? 8 : 16;
  const colX = colW.map((_, rank) => margin + colW.slice(0, rank).reduce((s, w) => s + w + GX, 0));
  for (const v of boxes.values()) {
    v.y += HEAD - top;
    v.x = colX[v.rank];
    v.w = colW[v.rank];
  }
  const bottom = Math.max(HEAD, ...[...boxes.values()].map(v => v.y + v.h));
  return {
    boxes, chains, columns, GX, back: [...back],
    width: colX.at(-1) + colW.at(-1) + margin,
    height: bottom + (back.size ? 30 + back.size * 12 : 24),
    heads: [
      { x: colX[0], text: t('routers') },
      deepest > 0 && { x: colX[1], text: t('nested') },
      { x: colX[deepest + 1], text: t('models') },
      { x: colX[deepest + 2], text: t('servedBy') },
    ].filter(Boolean),
  };
}

/** The path of an edge and the point where its label goes. */
function route(edge, where, offset) {
  const a = where.boxes.get(edge.from);
  const b = where.boxes.get(edge.to);
  const x1 = a.x + a.w;
  const y1 = a.y + a.h / 2 + offset;
  const x2 = b.x;
  const y2 = b.y + b.h / 2 + offset;
  if (!where.chains.has(edge.id)) {
    // Back to an earlier column: under every card in between, turning in the gutters.
    // A router that lists itself only needs to get round its own card.
    const under = edge.from === edge.to ? a.y + a.h - 6
      : Math.max(a.y + a.h, b.y + b.h, ...where.columns.slice(Math.min(a.rank, b.rank), Math.max(a.rank, b.rank) + 1).flat().map(v => v.y + v.h));
    const low = under + 16 + (edge.from === edge.to ? 0 : Math.max(0, where.back.indexOf(edge.id)) * 12) + offset;
    const c = where.GX * 0.66;
    return {
      d: `M${x1} ${y1} C${x1 + c} ${y1} ${x1 + c} ${low} ${x1} ${low} L${x2} ${low} C${x2 - c} ${low} ${x2 - c} ${y2} ${x2} ${y2}`,
      label: [(x1 + x2) / 2, low],
    };
  }
  const points = [[x1, y1]];
  for (const v of where.chains.get(edge.id)) points.push([v.x, v.y + v.h / 2], [v.x + v.w, v.y + v.h / 2]);
  points.push([x2, y2]);
  let d = `M${x1} ${y1}`;
  for (let i = 1; i < points.length; i++) {
    const [px, py] = points[i - 1];
    const [qx, qy] = points[i];
    d += i % 2 ? ` C${(px + qx) / 2} ${py} ${(px + qx) / 2} ${qy} ${qx} ${qy}` : ` L${qx} ${qy}`;
  }
  // A long edge has a level stretch of its own for the label. A short one gets it
  // towards the far end, clear of the fan-out.
  const lane = where.chains.get(edge.id)[0];
  if (lane) return { d, label: [lane.x + lane.w / 2, lane.y + lane.h / 2] };
  const [qx, qy] = points[1];
  const s = 0.68;
  const mix = 3 * s * s - 2 * s * s * s;
  const along = 1.5 * s * (1 - s) + s * s * s;
  return { d, label: [x1 + (qx - x1) * along, y1 + (qy - y1) * mix] };
}

/* ---- words ---- */

const reasonText = code => (code ? T[lang].why[code] : '');
const statusText = m => (m.status === 'cannot-answer' ? `${t('cannot')}: ${reasonText(m.reason)}` : T[lang].st[m.status]);

function nodeMeta(n) {
  if (n.kind === 'router') {
    if (n.pending === 'removed') return t('toDelete');
    const r = n.router;
    const bits = [];
    if (!r.enabled) bits.push(t('routerOff'));
    else if (!r.usable) bits.push(t('cannotShort'));
    else bits.push(T[lang].usable(r.usable));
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
  if (e.backup) bits.push(t('backup'));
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
  const used = new Set((preview.view.routers.find(r => lower(r.name) === lower(router))?.members || []).map(m => listId(m.list)));
  const own = valid.filter(l => used.has(listId(l)));
  return own.length === 1 ? own[0] : null;
}

const listOption = l => h('option', { value: listKey(l) },
  l.kind === 'compat' ? `${listLabel(l)} · ${t('priority').toLowerCase()} ${groupOf(l).priority}` : listLabel(l));

async function addToRouter(router, model) {
  const valid = listsFor(router, model);
  if (!valid.length) { say(() => T[lang].already(model, router), true); render(); return; }
  // A second copy in another list (a backup tier, say) is never chosen silently.
  const listed = preview.view.routers.find(r => lower(r.name) === lower(router))?.members.some(m => lower(m.name) === lower(model));
  let list = listed ? null : obviousList(router, valid);
  if (!list) {
    const where = h('select', { id: 'where' }, valid.map(listOption));
    if (!await dialog(`${model} → ${router}`, [h('label', {}, t('storedIn'), where)], t('add'))) return;
    list = JSON.parse(where.value);
  }
  G.selected = `r:${lower(router)}`;
  G.sheet = null;
  await stage({ op: 'add_member', list, router, model }, addedNote(model, router, list));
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
      class: 'option', role: 'option', 'data-name': item.name, 'aria-selected': 'false',
      onclick: () => choose(item), ondblclick: () => $('confirm').click(),
    }, render(item))));
    note.textContent = !found.length ? t('noMatch') : found.length > shown.length ? T[lang].more(found.length - shown.length) : '';
    choose(shown[0] || null);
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
  if (!destinations().length) {
    await dialog(t('newRouter'), [h('p', {}, t('needGroup')), newGroupForm(() => $('dialog').close())], t('ok'));
    return;
  }
  const items = candidates().filter(c => !router || listsFor(router, c.name).length);
  const name = router ? null : h('input', { id: 'new-name', maxlength: 200, autocomplete: 'off', autofocus: true });
  const where = h('select', { id: 'where' });
  const list = searchList(items, candidateRow);
  list.onchange(item => {
    const valid = item ? listsFor(router || name.value.trim() || '\n', item.name) : [];
    const keep = where.value;
    where.replaceChildren(...valid.map(listOption));
    const best = router && obviousList(router, valid);
    if (best) where.value = listKey(best);
    else if (valid.some(l => listKey(l) === keep)) where.value = keep;
  });
  name?.addEventListener('input', list.refresh);
  list.fill();
  if (preferred) list.choose(items.find(c => c.name === preferred));
  const body = [name && h('label', {}, t('name'), name), ...list.nodes, h('label', {}, t('storedIn'), where), h('p', { class: 'hint' }, t('pool'))];
  const yes = await dialog(router ? T[lang].addMemberTo(router) : t('newRouter'), body.filter(Boolean), router ? t('add') : t('create'));
  if (!yes) return;
  const target = router || name.value.trim();
  const item = list.value();
  if (!target || !item || !where.value) { say(() => t('chooseFirst'), true); render(); return; }
  if (!router && preview.view.routers.some(r => lower(r.name) === lower(target))) {
    say(() => T[lang].exists(target), true);
    render();
    return;
  }
  G.selected = `r:${lower(target)}`;
  G.sheet = null;
  const chosen = JSON.parse(where.value);
  await stage({ op: 'add_member', list: chosen, router: target, model: item.name }, addedNote(item.name, target, chosen));
}

/** Keyboard and click alternative to dragging a name from the palette. */
async function addName(model, ask = false) {
  const selected = !ask && G.selected?.startsWith('r:') && preview.view.routers.find(r => `r:${lower(r.name)}` === G.selected);
  if (selected) return addToRouter(selected.name, model);
  if (!preview.view.routers.length) return pickMember(null, model);
  const items = preview.view.routers.filter(r => listsFor(r.name, model).length).map(r => ({ name: r.name }));
  const list = searchList(items, r => [icon('router'), h('span', { class: 'name' }, r.name)]);
  list.fill();
  if (await dialog(T[lang].addSome(model), list.nodes, t('add')) && list.value()) await addToRouter(list.value().name, model);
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
          n.classList.toggle('droppable', !!listsFor(n.dataset.router, name).length);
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

/** Show the graph; unless asked for everything, never so small it cannot be read. */
function fit(everything) {
  const c = $('canvas');
  const l = G.layout;
  if (!c || !l || !c.clientWidth) return;
  const least = everything === true ? 0.2 : G.narrow ? 0.72 : 0.78;
  G.z = Math.max(least, Math.min(1.15, (c.clientWidth - 8) / l.width, (c.clientHeight - 64) / l.height));
  G.x = Math.max(4, (c.clientWidth - l.width * G.z) / 2);
  G.y = Math.max(52, (c.clientHeight - l.height * G.z) / 2);
  transform();
}

/** Bring a node into view, moving as little as possible unless `middle`. */
function reveal(id, middle = false) {
  const c = $('canvas');
  const v = G.layout?.boxes.get(id);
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
    G.y += visible / 2 - (top + tall / 2);
  } else {
    if (left < 8) G.x += 8 - left;
    else if (left + w > c.clientWidth - 8) G.x += c.clientWidth - 8 - left - w;
    if (top < 52) G.y += 52 - top;
    else if (top + tall > visible - 8) G.y += visible - 8 - top - tall;
  }
  transform();
}

function panAndZoom(canvas) {
  const pointers = new Map();
  let moved = false;
  let background = false;
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('.canvas-tools, .legend, .node-add, .grip')) return;
    // A mouse drag that starts on a node carries the name; a finger pans.
    const onItem = e.target.closest('.node, .edge-hit, .tag');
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

function select(id, { open: show = true, middle = false } = {}) {
  G.selected = id;
  if (id && !id.startsWith('e:')) G.active = id;
  G.sheet = id && show ? 'inspector' : G.sheet === 'inspector' ? null : G.sheet;
  if (!id) G.isolate = false;
  render();
  // Jumping there from a list must land at a size that can be read.
  if (id && middle) G.z = Math.max(G.z, 0.85);
  if (id) reveal(id, middle || (G.narrow && G.sheet === 'inspector'));
}

/** Arrows: left and right follow edges, up and down walk the column. */
function moveFocus(model, id, key) {
  const v = G.layout.boxes.get(id);
  let next;
  if (key === 'ArrowUp' || key === 'ArrowDown') {
    const column = G.layout.columns[v.rank].filter(b => !b.dummy).sort((a, b) => a.y - b.y);
    next = column[column.findIndex(b => b.id === id) + (key === 'ArrowDown' ? 1 : -1)]?.id;
  } else {
    const right = key === 'ArrowRight';
    next = model.edges.filter(e => (right ? e.from : e.to) === id).map(e => (right ? e.to : e.from))
      .sort((a, b) => G.layout.boxes.get(a).y - G.layout.boxes.get(b).y)[0];
  }
  if (!next) return;
  G.active = next;
  const el = document.querySelector(`[data-key="${CSS.escape(`node:${next}`)}"]`);
  document.querySelectorAll('.node-main').forEach(b => b.setAttribute('tabindex', b === el ? '0' : '-1'));
  el.focus({ preventScroll: true });
  reveal(next);
}

function nodeView(model, n, lit, q) {
  const v = G.layout.boxes.get(n.id);
  const classes = ['node', n.kind, `state-${n.state}`];
  if (n.pending) classes.push(`pending-${n.pending}`);
  if (G.selected === n.id) classes.push('selected');
  if (lit && !lit.has(n.id)) classes.push('dim');
  if (q && lower(n.name).includes(q)) classes.push('match');
  const meta = nodeMeta(n);
  const main = h('button', {
    type: 'button', class: 'node-main', 'data-key': `node:${n.id}`, title: n.name,
    tabindex: G.active === n.id ? '0' : '-1', 'aria-pressed': String(G.selected === n.id),
    'aria-label': `${t({ router: 'kindRouter', model: 'kindModel', provider: 'servedBy' }[n.kind])}: ${n.name}. ${meta}`,
    onclick: () => { if (!dragged) select(n.id); },
    onkeydown: e => {
      if (e.key.startsWith('Arrow')) { e.preventDefault(); moveFocus(model, n.id, e.key); }
      else if (e.key === 'Escape') { e.preventDefault(); select(null); }
    },
  }, icon(n.kind), h('span', { class: 'node-text' },
    h('span', { class: 'node-name' }, n.name),
    h('span', { class: 'node-meta' }, h('span', { class: 'dot' }), h('span', {}, meta))));
  const el = h('div', { class: classes.join(' '), 'data-node': n.id, 'data-router': n.router ? n.name : undefined }, main);
  if (n.kind === 'router' && n.router) {
    el.append(h('button', {
      type: 'button', class: 'node-add', tabindex: G.active === n.id ? '0' : '-1', 'data-key': `add:${n.id}`,
      title: T[lang].addMemberTo(n.name), 'aria-label': T[lang].addMemberTo(n.name), onclick: () => pickMember(n.name),
    }, icon('plus')));
  }
  // Models and routers can be dragged onto a router; on touch only by the grip.
  if (n.kind === 'model' || (n.kind === 'router' && n.router)) {
    const grip = h('span', { class: 'grip', 'aria-hidden': 'true', title: t('dragHint') }, icon('grip'));
    dragSource(grip, n.name, true);
    dragSource(main, n.name, false);
    el.append(grip);
  }
  el.style.left = `${v.x}px`;
  el.style.top = `${v.y}px`;
  el.style.width = `${v.w}px`;
  el.style.height = `${v.h}px`;
  return el;
}

function edgesView(model, lit) {
  const root = svg('svg', { class: 'edges', width: G.layout.width, height: G.layout.height + 40, 'aria-hidden': 'true' },
    svg('defs', {}, svg('marker', { id: 'arrow', viewBox: '0 0 8 8', refX: 7.5, refY: 4, markerWidth: 8, markerHeight: 8, markerUnits: 'userSpaceOnUse', orient: 'auto' },
      svg('path', { d: 'M0 0 8 4 0 8z', class: 'arrow' }))));
  const pairs = new Map();
  for (const e of model.edges) pairs.set(`${e.from}>${e.to}`, (pairs.get(`${e.from}>${e.to}`) || 0) + 1);
  const nth = new Map();
  const labels = [];
  const hits = [];
  // Draw what matters last, so it stays on top.
  const weight = e => (lit && lit.has(e.from) && lit.has(e.to) ? 4 : 0) + (e.pending ? 3 : e.state === 'loop' ? 2 : e.state === 'ok' ? 1 : 0);
  for (const e of [...model.edges].sort((a, b) => weight(a) - weight(b))) {
    const pair = `${e.from}>${e.to}`;
    const i = nth.get(pair) || 0;
    nth.set(pair, i + 1);
    const { d, label } = route(e, G.layout, (i - (pairs.get(pair) - 1) / 2) * 12);
    const dim = lit && !(lit.has(e.from) && lit.has(e.to)) ? ' dim' : '';
    const classes = `edge ${e.state}${e.backup ? ' backup' : ''}${e.pending ? ` pending-${e.pending}` : ''}${G.selected === e.id ? ' selected' : ''}${dim}`;
    if (e.pending || G.selected === e.id) root.append(svg('path', { d, class: `halo ${G.selected === e.id ? 'selected' : e.pending}${dim}` }));
    root.append(svg('path', { d, class: classes, 'data-edge': e.id, 'marker-end': e.kind === 'member' ? 'url(#arrow)' : undefined }));
    if (e.kind !== 'member') continue;
    // The gaps between columns on a phone only fit a symbol.
    const word = (long, short) => (G.narrow ? short : long);
    const text = e.pending === 'removed' ? word(t('removing'), '−') : e.pending === 'added' ? '+' : e.state === 'loop' ? t('loop')
      : e.state === 'off' ? word(t('offTag'), '‖') : e.state === 'broken' || e.state === 'warn' ? '!'
        : e.backup ? word(`${t('backup')} ${e.member.priority}`, String(e.member.priority)) : '';
    if (text) labels.push({ text, at: label, classes: `tag ${e.state}${e.pending ? ` pending-${e.pending}` : ''}${dim}`, id: e.id });
    const hit = svg('path', { d, class: 'edge-hit', 'data-hit': e.id, onclick: () => select(e.id) },
      svg('title', {}, `${e.router} → ${e.member.name}: ${edgeText(e)}`));
    hits.push(hit);
  }
  root.append(...hits);
  for (const l of labels) {
    const width = [...l.text].length * 6.4 + 12;
    root.append(svg('g', { class: l.classes, onclick: () => select(l.id) },
      svg('rect', { x: l.at[0] - width / 2, y: l.at[1] - 9, width, height: 18, rx: 9 }),
      svg('text', { x: l.at[0], y: l.at[1] + 3.8, 'text-anchor': 'middle' }, l.text)));
  }
  return root;
}

function paletteItems() {
  const q = lower(G.query.trim());
  const all = candidates().filter(c => lower(c.name).includes(q));
  const selected = G.selected?.startsWith('r:') && preview.view.routers.find(r => `r:${lower(r.name)}` === G.selected);
  const dead = c => c.router && preview.view.routers.some(r => r.name === c.name && r.enabled && !r.usable);
  const item = c => {
    const label = selected ? T[lang].addTo(selected.name) : T[lang].addSome(c.name);
    const node = c.router ? `r:${lower(c.name)}` : [...(G.layout?.boxes.keys() || [])].find(id => id.startsWith(`m:${lower(c.name)}|`));
    const grip = h('span', { class: 'grip', 'aria-hidden': 'true' }, icon('grip'));
    dragSource(grip, c.name, true);
    const main = h('button', {
      type: 'button', class: 'item-main', 'data-key': `item:${c.name}`, title: c.name,
      onclick: () => { if (!dragged) node ? select(node, { open: !G.narrow, middle: true }) : addName(c.name); },
    }, icon(c.router ? 'router' : 'model'), h('span', { class: 'item-text' },
      h('span', { class: 'name' }, c.name),
      !c.router && h('span', { class: 'muted' }, [...c.sources].join(', ')),
      dead(c) && h('span', { class: 'muted why' }, t('cannotShort'))));
    dragSource(main, c.name, false);
    const current = !!node && node === G.selected;
    return h('li', { 'data-item': c.name, class: current ? 'current' : undefined }, grip, main,
      h('button', { type: 'button', class: 'item-add', 'data-key': `item-add:${c.name}`, title: label, 'aria-label': `${label}: ${c.name}`, onclick: () => addName(c.name) }, icon('plus')));
  };
  const section = (title, list) => list.length ? [h('h3', {}, `${title} `, h('span', { class: 'count' }, String(list.length))), h('ul', {}, list.slice(0, 120).map(item)),
    list.length > 120 && h('p', { class: 'hint' }, T[lang].more(list.length - 120))] : [];
  return [
    ...section(t('routers'), all.filter(c => c.router)),
    ...section(t('models'), all.filter(c => !c.router)),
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
      const named = [...G.layout.boxes].filter(([id, v]) => !v.dummy && !id.startsWith('p:')).map(([id]) => [id, id.slice(2).split('|')[0]]);
      const hit = (named.find(([, name]) => name === q) || named.find(([, name]) => name.includes(q)))?.[0];
      if (hit) select(hit, { middle: true, open: false });
    },
  });
  return h('aside', { class: 'panel', id: 'palette', 'aria-label': t('palette') },
    h('div', { class: 'panel-head' }, search,
      h('button', { type: 'button', class: 'sheet-close', 'aria-label': t('close'), onclick: () => { G.sheet = null; render(); } }, icon('close'))),
    h('p', { class: 'hint' }, t('dragHint')), items);
}

/* ---- inspector ---- */

const chip = (kind, text) => h('span', { class: `badge ${kind}` }, text);
const nodeLink = (id, name, extra) => h('button', { type: 'button', class: 'link', 'data-key': `link:${id}`, onclick: () => select(id, { middle: true }) }, name, extra);

function memberActions(router, m) {
  const base = { list: m.list, router, model: m.name };
  return h('span', { class: 'row actions' },
    h('button', { type: 'button', class: 'small act-member-toggle', 'data-key': `toggle:${memberId(router, m)}`, onclick: () => stage({ op: 'set_member', ...base, enabled: !m.enabled }) }, m.enabled ? t('disable') : t('enable')),
    h('button', { type: 'button', class: 'small danger act-member-remove', 'data-key': `remove:${memberId(router, m)}`, onclick: () => stage({ op: 'remove_member', ...base }) }, t('remove')));
}

function inspectRouter(n, model) {
  const r = n.router;
  if (!r) return [h('h2', {}, n.name), h('p', {}, t('toDelete'))];
  const state = !r.enabled ? chip('router-disabled', t('routerOff')) : !r.usable ? chip('no-usable', t('cannot')) : chip('ok', T[lang].usable(r.usable));
  const order = tiers(r, preview.view);
  const staged = (router, m) => {
    const pending = model.edges.find(e => e.id === memberId(router, m))?.pending;
    return pending && chip('pending', t(pending === 'added' ? 'isNew' : 'changed'));
  };
  const leaving = model.edges.filter(e => e.pending === 'removed' && e.from === n.id);
  const lists = [...new Map(r.members.map(m => [listId(m.list), m.list])).values()];
  return [
    h('p', { class: 'kicker' }, t('kindRouter')),
    h('h2', { tabindex: '-1' }, r.name),
    h('p', { class: 'row' }, state, r.in_cycle && chip('cycle', t('loop'))),
    r.enabled && !r.usable && h('p', { class: 'alert' }, `${t('cannot')}: ${reasonText(r.reason)}.`),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'primary act-add', 'data-key': 'act-add', onclick: () => pickMember(r.name) }, t('addMember')),
      h('button', { type: 'button', class: 'act-toggle', 'data-key': 'act-toggle', onclick: () => stage({ op: 'set_router', router: r.name, enabled: !r.enabled }) }, r.enabled ? t('disable') : t('enable')),
      h('button', { type: 'button', class: 'act-rename', 'data-key': 'act-rename', onclick: () => renameRouter(r.name) }, t('rename')),
      h('button', { type: 'button', class: 'danger act-delete', 'data-key': 'act-delete', onclick: () => deleteRouter(r.name) }, t('del'))),
    h('p', { class: 'hint' }, t('pool')),
    ...lists.map(list => {
      const members = r.members.filter(m => listId(m.list) === listId(list));
      const tier = list.kind === 'compat' ? order.indexOf(groupOf(list).priority) : -1;
      return h('section', { class: 'tier' },
        h('h3', {}, listLabel(list), order.length > 1 && list.kind === 'compat' && ` · ${t('priority').toLowerCase()} ${groupOf(list).priority}`, tier > 0 && chip('backup', t('backup'))),
        tier > 0 && h('p', { class: 'hint' }, t('backupHint')),
        h('ul', {}, members.map(m => h('li', { 'data-member': m.name, class: m.enabled ? '' : 'off' },
          h('div', { class: 'row' },
            nodeLink(m.router ? `r:${lower(m.name)}` : `m:${lower(m.name)}|${providersOf(m).join()}`, m.name),
            chip(m.status, m.status === 'cannot-answer' ? t('cannot') : T[lang].st[m.status]),
            staged(r.name, m)),
          m.status === 'cannot-answer' && h('p', { class: 'hint' }, reasonText(m.reason)),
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
      h('h3', {}, t('usedBy')),
      h('ul', {}, routers.map(e => h('li', { class: 'row' }, nodeLink(e.from, e.router), chip(e.member.status, edgeText(e))))),
      h('button', { type: 'button', class: 'act-add-to', 'data-key': 'act-add-to', onclick: () => addName(n.name, true) }, T[lang].addSome(n.name)),
    ];
  }
  const models = model.edges.filter(e => e.to === n.id).map(e => model.nodes.get(e.from));
  const group = n.type === 'group' && preview.view.groups.find(g => g.index === n.group);
  return [
    h('p', { class: 'kicker' }, t(n.type === 'login' ? 'loginNode' : n.type === 'key' ? 'keyNode' : 'groupNode')),
    h('h2', { tabindex: '-1' }, n.name),
    h('p', { class: 'muted' }, nodeMeta(n)),
    group && groupCard(group),
    h('h3', {}, t('models')),
    h('ul', {}, models.map(m => h('li', {}, nodeLink(m.id, m.name)))),
  ];
}

/** What breaks requests first, then what merely deserves a look. */
const SEVERITY = ['cycle', 'no-usable', 'cannot-answer', 'unavailable', 'self-key', 'provider-disabled', 'ignored', 'router-disabled', 'shadows-model', 'disabled', 'single'];
const bySeverity = list => [...list].sort((a, b) => SEVERITY.indexOf(a.code) - SEVERITY.indexOf(b.code));

function inspectNothing() {
  const view = preview.view;
  const s = view.settings;
  return [
    h('p', { class: 'kicker' }, t('overview')),
    h('h2', { tabindex: '-1' }, T[lang].problems(view.warnings.length)),
    view.warnings.length ? warningList(bySeverity(view.warnings), w => select(`r:${lower(w.router)}`, { middle: true }))
      : h('p', { class: 'muted' }, t('noWarnings')),
    h('h3', {}, t('groups')),
    h('p', { class: 'hint' }, t('priorityHint')),
    ...view.groups.map(groupCard),
    h('details', { class: 'add', 'data-key': 'new-group' }, h('summary', {}, t('newGroup')), newGroupForm()),
    h('h3', {}, t('routing')),
    h('p', { class: 'muted' }, `${t('strategy')}: ${s.strategy} · ${t('affinity')}: ${s.session_affinity ? t('yes') : t('no')}`),
    h('p', { class: 'hint' }, t('routingHint')),
  ];
}

function inspector(model) {
  const edge = G.selected?.startsWith('e:') && model.edges.find(e => e.id === G.selected);
  const n = model.nodes.get(G.selected);
  const body = edge ? inspectEdge(model, edge) : n?.kind === 'router' ? inspectRouter(n, model) : n ? inspectOther(model, n) : inspectNothing();
  return h('aside', { class: 'panel', id: 'inspector', 'aria-label': t('details') },
    h('button', { type: 'button', class: 'sheet-close', 'aria-label': t('close'), onclick: () => { G.sheet = null; render(); } }, icon('close')),
    body.filter(Boolean));
}

function legend() {
  const row = (cls, text) => h('li', {}, svg('svg', { viewBox: '0 0 34 10', class: 'swatch', 'aria-hidden': 'true' },
    cls.includes('pending') ? svg('path', { d: 'M2 5h30', class: 'halo added' }) : null, svg('path', { d: 'M2 5h30', class: `edge ${cls}` })), text);
  const box = h('details', { class: 'legend', open: G.legend }, h('summary', {}, t('legend')), h('ul', {},
    row('ok', t('lReady')), row('ok backup', t('lBackup')), row('off', t('lOff')), row('broken', t('lBroken')),
    row('warn', t('lWarn')), row('loop', t('lLoop')), row('ok pending-added', t('lPending'))));
  box.addEventListener('toggle', () => { G.legend = box.open; });
  return box;
}

function renderGraph() {
  const narrow = narrowNow();
  if (narrow !== G.narrow) { G.narrow = narrow; G.fitted = false; }
  const full = graphModel();
  if (G.selected && !full.nodes.has(G.selected) && !full.edges.some(e => e.id === G.selected)) G.selected = null;
  const lit = related(full, G.selected);
  let model = full;
  if (G.isolate && lit) {
    model = {
      nodes: new Map([...full.nodes].filter(([id]) => lit.has(id))),
      edges: full.edges.filter(e => lit.has(e.from) && lit.has(e.to)),
    };
  }
  G.layout = layout(model, narrow);
  if (!model.nodes.has(G.active)) G.active = model.nodes.keys().next().value || null;
  const q = lower(G.query.trim());

  const world = h('div', { class: 'world' }, edgesView(model, lit),
    ...(model.nodes.size ? G.layout.heads.map(head => {
      const el = h('span', { class: 'column-head' }, head.text);
      el.style.left = `${head.x}px`;
      return el;
    }) : []),
    // Keyboard order follows the columns, then top to bottom.
    ...[...model.nodes.values()]
      .sort((a, b) => G.layout.boxes.get(a.id).x - G.layout.boxes.get(b.id).x || G.layout.boxes.get(a.id).y - G.layout.boxes.get(b.id).y)
      .map(n => nodeView(model, n, G.isolate ? null : lit, q)));
  world.style.width = `${G.layout.width}px`;
  world.style.height = `${G.layout.height}px`;

  const tool = (id, label, body, onclick, extra = {}) => h('button', { type: 'button', id, 'data-key': id, title: label, 'aria-label': label, onclick, ...extra }, body);
  const canvas = h('div', { class: 'canvas', id: 'canvas', tabindex: '0', role: 'group', 'aria-label': t('canvas'), 'data-key': 'canvas' },
    world,
    !model.nodes.size && h('div', { class: 'empty' }, h('p', {}, t('emptyGraph')), h('p', { class: 'hint' }, t('pool'))),
    h('div', { class: 'canvas-tools' },
      h('button', { type: 'button', class: 'primary', id: 'graph-new', 'data-key': 'graph-new', 'aria-label': t('newRouter'), onclick: () => pickMember(null) },
        icon('plus'), t(narrow ? 'newShort' : 'newRouter')),
      narrow && tool('show-palette', t('models'), t('models'), () => { G.sheet = 'palette'; render(); }),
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
    legend());
  panAndZoom(canvas);

  const scrolls = ['#palette .items', '#inspector'].map(at => [at, document.querySelector(at)?.scrollTop || 0]);
  $('app').replaceChildren(h('div', { class: 'studio', 'data-sheet': G.sheet || undefined }, palette(), canvas, inspector(full)));
  for (const [at, top] of scrolls) document.querySelector(at).scrollTop = top;
  if (!G.fitted) { fit(); G.fitted = true; } else transform();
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
