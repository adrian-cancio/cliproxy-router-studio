'use strict';
/* Live traffic: the plugin's counters, placed on the connections they can be traced
   to. Off unless the config says `traffic: true`; then the page asks every few
   seconds and keeps the answer only in memory. */

Object.assign(T.en, {
  trafficOff: 'Traffic: off', trafficAsk: 'Count live traffic?', trafficTitle: 'Live traffic', turnOn: 'Turn on', turnOff: 'Turn off',
  trafficWhat: 'Router Studio will count, for each connection: calls, failed calls, average time and the last failure code, and at which router each request started. The graph then shows which connections are used.',
  trafficPrivacy: 'The proxy hands the plugin a record after each request. That record also holds keys, account names and error text: Router Studio reads only names, numbers and the request ids that join the levels of one request, and keeps no prompts, answers, keys or emails. The ids are held hashed, in memory, for a few minutes and never shown.',
  trafficMemory: 'Counts stay in memory for up to an hour and are lost when the proxy restarts or you turn this off. Requests are never changed and answers do not wait for the counting; handing over the records costs the proxy some CPU.',
  trafficStaged: 'Turning it on changes one line of your config. Nothing happens until you review and apply.',
  trafficWillStart: 'Starts when you apply.', trafficWillStop: 'Stops, and its counts are deleted, when you apply.',
  trafficStarting: 'On in the config, but the plugin is not counting yet. If this stays, restart the proxy.',
  trafficReading: 'Reading…', trafficError: 'The counts could not be read.', trafficLast: 'Last', trafficMinutes: n => `${n} min`,
  trafficCalls: n => (n === 1 ? '1 call' : `${n} calls`), trafficFailed: n => `${n} failed`,
  trafficNone: m => `No calls in the last ${m} min.`, trafficSince: t => `Counting for ${t}.`,
  trafficClear: 'Clear counts',
  trafficKey: 'On a line: share of the router · calls, then average time · failures. Thicker means more calls; a hairline means none.',
  trafficAbout: 'What these numbers can and cannot say',
  trafficLimits: [
    'A call is one attempt. A retry on another member counts on both, so a share is of calls sent, not of answers.',
    'Each router level is its own request to the proxy, and each reply names the request it was. In By router a lane uses that to count only what started at its router. Combined, the list and the details add all callers together.',
    'A call is attributed to no lane when a reply that would name the next level never came (given up or cut off), or when too many were waiting to be matched.',
    'A call to a nested router is held for 30 s, to see that no router above made it, before it gets a lane of its own. If every attempt of it failed, that cannot be told, and it is in no lane.',
    'All accounts of a login or provider are added together.',
    'Time is the average of answered calls; on a nested router it includes everything below.',
  ],
  trafficLanes: 'Each lane counts the calls that started at its router.',
  trafficDirect: names => `Calls sent straight to ${names} have their own lane.`,
  trafficMatching: n => (n === 1 ? '1 call is still being matched' : `${n} calls are still being matched`),
  trafficUnknown: n => (n === 1 ? '1 call could not be attributed' : `${n} calls could not be attributed`),
  trafficOutside: n => (n === 1 ? '1 call did not start at a router' : `${n} calls did not start at a router`),
  trafficInCombined: 'Combined counts them.', trafficAll: 'All callers:',
  trafficUnplaced: n => (n === 1 ? '1 call is on no line' : `${n} calls are on no line`),
  trafficUnplacedWhy: 'Models that are in no router, names or groups since changed, or records that fit more than one line:',
  trafficDropped: n => `${n} calls were left out: too many different connections.`,
  trafficShare: p => `${p} of this router`, trafficAverage: t => `average ${t}`, trafficLastError: s => `last: HTTP ${s}`,
  trafficIdleNote: m => `No calls in the last ${m} min.`,
  lWeight: 'thicker: more calls', lQuiet: 'hairline: no calls', lFailing: 'red border: some calls failed',
});
Object.assign(T.es, {
  trafficOff: 'Tráfico: apagado', trafficAsk: '¿Contar el tráfico en vivo?', trafficTitle: 'Tráfico en vivo', turnOn: 'Activar', turnOff: 'Apagar',
  trafficWhat: 'Router Studio contará, para cada conexión: llamadas, fallos, tiempo medio y el último código de error, y en qué router empezó cada petición. El grafo mostrará así qué conexiones se usan.',
  trafficPrivacy: 'El proxy entrega al plugin un registro después de cada petición. Ese registro incluye también claves, nombres de cuenta y texto de errores: Router Studio solo lee nombres, números y los identificadores de petición que unen los niveles de una misma petición, y no guarda prompts, respuestas, claves ni correos. Los identificadores se guardan resumidos (hash), en memoria, unos minutos, y nunca se muestran.',
  trafficMemory: 'Los contadores viven en memoria como mucho una hora y se pierden al reiniciar el proxy o al apagarlo. Las peticiones nunca se modifican y las respuestas no esperan al recuento; entregar los registros le cuesta al proxy algo de CPU.',
  trafficStaged: 'Activarlo cambia una línea de tu configuración. No ocurre nada hasta que revises y apliques.',
  trafficWillStart: 'Empieza cuando apliques.', trafficWillStop: 'Se detiene, y sus contadores se borran, cuando apliques.',
  trafficStarting: 'Activado en la configuración, pero el plugin aún no cuenta. Si sigue así, reinicia el proxy.',
  trafficReading: 'Leyendo…', trafficError: 'No se han podido leer los contadores.', trafficLast: 'Últimos', trafficMinutes: n => `${n} min`,
  trafficCalls: n => (n === 1 ? '1 llamada' : `${n} llamadas`), trafficFailed: n => (n === 1 ? '1 fallo' : `${n} fallos`),
  trafficNone: m => `Sin llamadas en los últimos ${m} min.`, trafficSince: t => `Contando desde hace ${t}.`,
  trafficClear: 'Borrar contadores',
  trafficKey: 'En cada línea: parte del router · llamadas, y debajo tiempo medio · fallos. Más gruesa es más llamadas; un hilo es ninguna.',
  trafficAbout: 'Qué pueden decir estos números y qué no',
  trafficLimits: [
    'Una llamada es un intento. Un reintento en otro miembro cuenta en los dos, así que la parte es de llamadas enviadas, no de respuestas.',
    'Cada nivel de router es una petición propia al proxy, y cada respuesta dice qué petición fue. En «Por router», cada carril usa eso para contar solo lo que empezó en su router. «Combinado», la lista y los detalles suman todos los orígenes.',
    'Una llamada no se atribuye a ningún carril cuando no llegó la respuesta que nombraría el siguiente nivel (abandonada o cortada), o cuando había demasiadas pendientes de enlazar.',
    'Una llamada a un router anidado espera 30 s, para ver que ningún router superior la hizo, antes de tener carril propio. Si fallaron todos sus intentos no se puede saber, y no está en ningún carril.',
    'Las cuentas de un mismo login o proveedor se suman.',
    'El tiempo es la media de las llamadas respondidas; en un router anidado incluye todo lo que hay debajo.',
  ],
  trafficLanes: 'Cada carril cuenta las llamadas que empezaron en su router.',
  trafficDirect: names => `Las llamadas directas a ${names} tienen su propio carril.`,
  trafficMatching: n => (n === 1 ? '1 llamada aún se está enlazando' : `${n} llamadas aún se están enlazando`),
  trafficUnknown: n => (n === 1 ? '1 llamada no se ha podido atribuir' : `${n} llamadas no se han podido atribuir`),
  trafficOutside: n => (n === 1 ? '1 llamada no empezó en un router' : `${n} llamadas no empezaron en un router`),
  trafficInCombined: '«Combinado» las cuenta.', trafficAll: 'Todos los orígenes:',
  trafficUnplaced: n => (n === 1 ? '1 llamada no está en ninguna línea' : `${n} llamadas no están en ninguna línea`),
  trafficUnplacedWhy: 'Modelos que no están en ningún router, nombres o grupos que han cambiado, o registros que encajan en más de una línea:',
  trafficDropped: n => `${n} llamadas se han quedado fuera: demasiadas conexiones distintas.`,
  trafficShare: p => `${p} de este router`, trafficAverage: t => `media ${t}`, trafficLastError: s => `último: HTTP ${s}`,
  trafficIdleNote: m => `Sin llamadas en los últimos ${m} min.`,
  lWeight: 'más gruesa: más llamadas', lQuiet: 'hilo: sin llamadas', lFailing: 'borde rojo: hubo fallos',
});

const WINDOWS = [5, 15, 60];
const Traffic = {
  report: null, error: false, live: false, seen: '', stale: false, about: false, held: false,
  minutes: WINDOWS.includes(Number(store.get(localStorage, 'rs-minutes'))) ? Number(store.get(localStorage, 'rs-minutes')) : 15,
  byEdge: new Map(), unplaced: [], most: 0, byLane: new Map(), direct: new Set(), rest: null, timer: 0, asking: false, generation: 0,
};

/* ---- which connection a record belongs to ---- */

/** A name as the plugin counts it: no case, no thinking suffix. */
const counted = name => name.trim().replace(/\s*\([^()]*\)$/, '').toLowerCase();

/** What the proxy calls an OpenAI-compatible group in its records. */
function compatProvider(group) {
  const name = group.trim().toLowerCase();
  if (!name) return 'openai-compatibility';
  return name === 'openai-compatibility' || name.startsWith('openai-compatible-') ? name : `openai-compatible-${name}`;
}

/** The names a group answers to for `name`: itself, and under the group's prefix. */
const prefixed = (group, name) => (group?.prefix ? [name, `${group.prefix.toLowerCase()}/${name}`] : [name]);

/** Does a record belong to the connection from a router to one of its members, as the
    running config has it? */
function memberCall({ member: m, router: of }, groups) {
  const router = counted(of);
  const model = counted(m.name);
  if (m.list.kind === 'oauth') {
    const channel = m.list.channel.toLowerCase();
    return r => r.oauth && r.provider === channel && r.alias === router && r.model === model;
  }
  const group = groups[m.list.group];
  if (!group) return () => false;
  const provider = compatProvider(group.name);
  const names = prefixed(group, router);
  return r => !r.oauth && r.provider === provider && names.includes(r.alias) && r.model === model;
}

/** Does a record belong to the connection from a model to who serves it? */
function servedCall(edge, model, groups, drawn) {
  const name = counted(model.nodes.get(edge.from).name);
  const p = model.nodes.get(edge.to);
  if (p.type === 'login') {
    const channel = p.channel.toLowerCase();
    return r => r.oauth && r.provider === channel && r.model === name;
  }
  if (p.type === 'key') {
    const family = p.name.toLowerCase();
    return r => !r.oauth && r.provider === family && r.alias === name;
  }
  const provider = compatProvider(p.name);
  // A prefixed name with its own card is counted there.
  const names = prefixed(groups.find(g => g.index === p.group), name).filter(n => n === name || !drawn.has(n));
  return r => !r.oauth && r.provider === provider && names.includes(r.alias);
}

const emptyCount = () => ({ calls: 0, ok: 0, failed: 0, time: 0, status: 0, share: null });
function addRow(total, r) {
  total.calls += r.ok + r.failed;
  total.ok += r.ok;
  total.failed += r.failed;
  total.time += (r.latency_ms || 0) * r.ok;
  if (r.failed) total.status = r.last_status;
}

/** Place every row, or say that it has no place. */
function placeTraffic(model, rows) {
  const groups = preview.view.groups;
  // Records come from the running config, not from what is staged over it.
  const running = loaded.base.groups;
  const drawn = new Set([...model.nodes.values()].filter(n => n.kind === 'model').map(n => counted(n.name)));
  // A staged connection does not exist in the running proxy yet.
  const edges = model.edges.filter(e => e.pending !== 'added');
  const members = edges.filter(e => e.kind === 'member' && e.saved).map(e => [e, memberCall(e.saved, running)]);
  const served = edges.filter(e => e.kind === 'serves').map(e => [e, servedCall(e, model, groups, drawn)]);
  const byEdge = new Map();
  const unplaced = [];
  const put = (e, r) => {
    if (!byEdge.has(e.id)) byEdge.set(e.id, emptyCount());
    addRow(byEdge.get(e.id), r);
  };
  for (const r of rows) {
    const member = members.filter(([, fits]) => fits(r));
    // Two groups of one name cannot be told apart: draw it on neither.
    if (member.length === 1) put(member[0][0], r);
    // One name at one provider can have two cards; both show what it got.
    const serves = new Set(served.filter(([, fits]) => fits(r)).map(([e]) => e));
    // A router inside one provider asks under its own name: the same calls are what
    // that provider served for the member.
    const only = member.length === 1 ? member[0][0] : null;
    const group = only?.saved.member.list.kind === 'compat' ? running[only.saved.member.list.group] : null;
    if (group && !group.points_here) {
      const line = served.find(([e]) => e.from === only.to && model.nodes.get(e.to).group === group.index);
      if (line) serves.add(line[0]);
    }
    serves.forEach(e => put(e, r));
    if (member.length > 1 || (!member.length && !serves.size)) unplaced.push(r);
  }
  for (const from of new Set(members.map(([e]) => e.from))) {
    const own = members.filter(([e]) => e.from === from);
    const all = own.reduce((n, [e]) => n + (byEdge.get(e.id)?.calls || 0), 0);
    if (own.length < 2 || !all) continue;
    for (const [e] of own) if (byEdge.has(e.id)) byEdge.get(e.id).share = byEdge.get(e.id).calls / all;
  }
  return { byEdge, unplaced };
}

/* ---- which lane a call belongs to ---- */

/** The chains' counts by the router each began at, as the running config names them.
    A name that no router calls was asked for by a client. A name that one does call
    counts only once the plugin is certain no caller is coming. */
function placeLanes(model, rows, chains) {
  const running = loaded.base.groups;
  const routers = new Map(); // what can be asked for -> the router's node
  const called = new Set(); // names and nodes some router calls through the proxy
  const unlinked = new Set(); // names a call asked for without the host saying which request it made
  for (const e of model.edges) {
    if (e.kind !== 'member' || !e.saved) continue;
    const { member, router } = e.saved;
    const group = member.list.kind === 'compat' ? running[member.list.group] : null;
    const names = prefixed(group, counted(router));
    names.forEach(n => routers.set(n, e.from));
    // An entry or a group that is switched off calls nothing.
    if (!group || group.disabled || !member.enabled) continue;
    const fits = memberCall(e.saved, running);
    const sent = rows.filter(fits);
    // An address the page does not know may still lead back here: the replies say so.
    // Under the router's own name it is another proxy instead, or it would loop.
    if (!group.points_here && (names.includes(counted(member.name)) || !sent.some(r => r.ok > (r.unlinked || 0)))) continue;
    called.add(counted(member.name));
    if (e.to !== e.from) called.add(e.to);
    if (group.points_here && sent.some(r => r.unlinked)) unlinked.add(counted(member.name));
  }
  const byRouter = new Map();
  const rest = { matching: 0, unknown: 0, outside: 0 };
  let known = 0;
  for (const c of chains) {
    const node = routers.get(c.start);
    const calls = c.ok + c.failed;
    if (called.has(c.start) || called.has(node)) {
      if (!c.settled) { rest.matching += calls; known += calls; continue; }
      if (!c.sure || unlinked.has(c.start)) continue;
    }
    known += calls;
    if (!node) rest.outside += calls;
    else byRouter.set(node, [...(byRouter.get(node) || []), c]);
  }
  // All that is not accounted for, the calls the plugin could not keep apart included.
  rest.unknown = rows.reduce((n, r) => n + r.ok + r.failed, 0) - known;
  const byLane = new Map([...byRouter].map(([node, own]) => [node, placeTraffic(model, own).byEdge]));
  const tops = new Set(rootsOf(model));
  return { byLane, rest, direct: new Set([...byLane.keys()].filter(id => !tops.has(id))) };
}

/** A connection's numbers in the lane of `root`, or of all callers without one. */
const trafficCount = (e, root) => (root ? Traffic.byLane.get(root) : Traffic.byEdge)?.get(e.id);

/** Whether the graph is drawn with a lane per router. */
const inLanes = () => tab === 'graph' && grouped(graphModel());

/** What "By router" shows and what it leaves out, said above the graph. */
function lanesNote() {
  const { rest, direct } = Traffic;
  const names = [...direct].map(id => graphModel().nodes.get(id)?.name).filter(Boolean);
  const left = [
    rest.matching && t('trafficMatching')(rest.matching),
    rest.unknown > 0 && t('trafficUnknown')(rest.unknown),
    rest.outside && t('trafficOutside')(rest.outside),
  ].filter(Boolean);
  // A phone has room for what is missing only; the rest is under "What these numbers…".
  return h('p', { class: left.length ? 'hint' : 'hint traffic-key', id: 'traffic-lanes' },
    h('span', { class: 'traffic-key' }, [t('trafficLanes'), names.length && t('trafficDirect')(names.join(', '))].filter(Boolean).join(' '), ' '),
    left.length > 0 && `${left.join(' · ')}. ${t('trafficInCombined')}`);
}

/* ---- words ---- */

const percent = share => (share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`);
function duration(ms) {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(ms < 9950 ? 1 : 0)} s`;
}
const countingFor = s => (s < 60 ? `<${T[lang].trafficMinutes(1)}` : T[lang].trafficMinutes(Math.floor(s / 60)));
const compact = n => (n < 10000 ? n : `${Math.round(n / 1000)}k`);
const averageOf = c => (c.ok ? c.time / c.ok : null);

/** A member's numbers in a sentence, for the list and the details panel. */
function fillNote(el) {
  el.hidden = !Traffic.live;
  if (!Traffic.live) return el;
  const c = Traffic.byEdge.get(el.dataset.traffic);
  // Beside lanes that each show their own share of it, say that this is everything.
  const all = tab === 'graph' && G.layout?.grouped ? `${t('trafficAll')} ` : '';
  el.classList.toggle('failing', !!c?.failed);
  el.classList.toggle('muted', !c);
  el.textContent = all + (c ? [
    t('trafficCalls')(c.calls),
    c.share !== null && t('trafficShare')(percent(c.share)),
    c.ok && t('trafficAverage')(duration(averageOf(c))),
    c.failed && `${t('trafficFailed')(c.failed)}${c.status ? ` (${t('trafficLastError')(c.status)})` : ''}`,
  ].filter(Boolean).join(' · ') : t('trafficIdleNote')(Traffic.report.minutes));
  return el;
}
const trafficNote = (router, m) => fillNote(h('span', { class: 'traffic-note', 'data-traffic': memberId(router, m) }));

/* ---- on the graph ---- */

/** The two lines a connection says, or none without calls. */
function trafficLines(e, root) {
  const c = Traffic.live && trafficCount(e, root);
  if (!c) return null;
  const share = c.share === null ? '' : percent(c.share);
  const calls = G.narrow ? `${compact(c.calls)}×` : t('trafficCalls')(compact(c.calls));
  const state = e.kind === 'member' ? tagText(e) : '';
  const time = c.ok ? duration(averageOf(c)) : '';
  const failed = c.failed ? t('trafficFailed')(compact(c.failed)) : '';
  return [[state, share, calls].filter(Boolean).join(' · '), G.narrow ? failed || time : [time, failed].filter(Boolean).join(' · ')];
}

/** Room the label needs; a floor keeps the drawing still while numbers change. */
function trafficWidth(e, root) {
  const lines = trafficLines(e, root);
  if (!lines) return 0;
  return Math.max(G.narrow ? 52 : 92, Math.ceil(Math.max(...lines.map(l => [...l].length)) * 6.2) + 12);
}

/** Two-line labels need exits further apart. */
const trafficRoom = () => (Traffic.live ? { out: 32 } : {});

/** Thickness by calls, relative to the busiest connection. */
function trafficWeigh(path, e, root) {
  if (Traffic.live && e.pending !== 'added') {
    const c = trafficCount(e, root);
    path.style.strokeWidth = c ? `${1.8 + (G.narrow ? 2.4 : 4.2) * Math.sqrt(c.calls / Traffic.most)}px` : '1px';
    if (c) path.dataset.calls = c.calls;
  }
  return path;
}

function trafficMark(link, e, root, classes, events) {
  const lines = trafficLines(e, root);
  if (!lines) return null;
  const c = trafficCount(e, root);
  const width = trafficWidth(e, root);
  const x = link.start[0] + 6;
  const y = link.start[1];
  return svg('g', { class: `tag traffic ${e.state}${c.failed ? ' failing' : ''}${classes}`, 'data-of': e.id, 'data-lane': link.from.lane, ...events },
    svg('rect', { x, y: y - 14, width, height: 28, rx: 8 }),
    svg('text', { x: x + width / 2, y: y - 2.5, 'text-anchor': 'middle' }, lines[0]),
    svg('text', { x: x + width / 2, y: y + 9.5, 'text-anchor': 'middle', class: 'second' }, lines[1]));
}

function trafficLegend() {
  if (!Traffic.live) return [];
  // The page's policy refuses style attributes; setting the property is allowed.
  const line = width => {
    const path = svg('path', { d: 'M2 5h30', class: 'edge neutral' });
    path.style.strokeWidth = `${width}px`;
    return path;
  };
  return [['lWeight', line(6)], ['lQuiet', line(1)], ['lFailing', svg('rect', { x: 6, y: 1, width: 22, height: 8, rx: 3, class: 'swatch-failing' })]]
    .map(([text, body]) => h('li', {}, svg('svg', { viewBox: '0 0 34 10', class: 'swatch', 'aria-hidden': 'true' }, body), t(text)));
}

/* ---- the strip, the switch and the polling ---- */

// `base` is missing while a reload is still reading the logins.
const trafficSaved = () => !!loaded?.base?.settings.traffic;

async function askTraffic(clear = false) {
  const res = await call(`${MGMT}/router-studio/traffic`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ minutes: Traffic.minutes, clear }),
  });
  return res.json();
}

/** Redrawing must not pull anything from under the user. */
const trafficCanDraw = () => !busy && !Traffic.held && !$('dialog').open && !$('menu')
  && !document.body.classList.contains('dragging') && !document.activeElement?.matches?.('input, textarea, select');

/** Numbers on the graph change its layout; the list only needs its notes filled. */
function trafficDraw() {
  // An open form in the details panel would be rebuilt under the user: the strip only.
  if (tab === 'graph' && !$('app').querySelector('#inspector details.add[open], #inspector details.advanced[open]')) render();
  else {
    trafficSync();
    if (tab === 'list') document.querySelectorAll('[data-traffic]').forEach(fillNote);
    else return;
  }
  Traffic.stale = false;
}

async function pollTraffic(clear = false) {
  clearTimeout(Traffic.timer);
  Traffic.timer = 0;
  if (!preview || !trafficSaved()) return;
  if (!document.hidden || clear) {
    const generation = ++Traffic.generation;
    Traffic.asking = true;
    let report = null;
    try {
      report = await askTraffic(clear);
    } catch (e) {
      // Like any other request: ask for the key again, rather than keep trying.
      if (e.status === 401 || e.status === 403) { Traffic.asking = false; run(async () => { throw e; }); return; }
    }
    // A later question, or logging out, makes this answer old.
    if (generation !== Traffic.generation || !preview) return;
    Traffic.asking = false;
    const seen = report ? JSON.stringify({ ...report, seconds: Math.floor(report.seconds / 60) }) : 'error';
    if (seen !== Traffic.seen) Traffic.stale = true;
    Traffic.seen = seen;
    Traffic.error = !report;
    if (report) Traffic.report = report;
  }
  if (Traffic.stale && trafficCanDraw()) trafficDraw();
  if (!Traffic.timer && !Traffic.asking) Traffic.timer = setTimeout(pollTraffic, 3000);
}

function enableTraffic() {
  return dialog(t('trafficAsk'), [
    h('p', {}, t('trafficWhat')),
    h('p', {}, t('trafficPrivacy')),
    h('p', {}, t('trafficMemory')),
    h('p', { class: 'hint' }, t('trafficStaged')),
  ], t('turnOn')).then(yes => yes && stage({ op: 'set_traffic', enabled: true }));
}

function trafficWindow(minutes) {
  Traffic.minutes = minutes;
  store.set(localStorage, 'rs-minutes', String(minutes));
  pollTraffic();
}

function trafficStrip(staged, saved) {
  const report = Traffic.report;
  const head = h('strong', {}, t('trafficTitle'));
  if (!saved) return [head, h('span', {}, t('trafficWillStart'))];
  const off = staged && h('button', { type: 'button', class: 'small', id: 'traffic-off', 'data-key': 'traffic-off', onclick: () => stage({ op: 'set_traffic', enabled: false }) }, t('turnOff'));
  const stopping = !staged && h('span', {}, t('trafficWillStop'));
  if (!report || !report.enabled) {
    return [head, h('span', { id: 'traffic-state' }, t(Traffic.error ? 'trafficError' : report ? 'trafficStarting' : 'trafficReading')), stopping, off];
  }
  const calls = report.rows.reduce((n, r) => n + r.ok + r.failed, 0);
  const failed = report.rows.reduce((n, r) => n + r.failed, 0);
  const unplaced = Traffic.unplaced.reduce((n, r) => n + r.ok + r.failed, 0);
  const about = h('details', { class: 'traffic-about', open: Traffic.about },
    h('summary', { 'data-key': 'traffic-about' }, unplaced ? `${t('trafficAbout')} · ${t('trafficUnplaced')(unplaced)}` : t('trafficAbout')),
    h('p', { class: 'traffic-key-long' }, t('trafficKey')),
    h('ul', {}, t('trafficLimits').map(l => h('li', {}, l))),
    unplaced > 0 && h('p', {}, t('trafficUnplacedWhy')),
    unplaced > 0 && h('ul', { id: 'traffic-unplaced' }, Traffic.unplaced.slice(0, 20).map(r => h('li', {},
      `${r.provider.replace(/^openai-compatible-/, '')}: ${r.alias}${r.alias === r.model ? '' : ` → ${r.model}`} · ${t('trafficCalls')(r.ok + r.failed)}${r.failed ? ` · ${t('trafficFailed')(r.failed)}` : ''}`))));
  about.addEventListener('toggle', () => { Traffic.about = about.open; });
  return [head,
    h('span', { class: 'traffic-window', role: 'group', 'aria-label': t('trafficLast') }, h('span', {}, t('trafficLast')),
      WINDOWS.map(m => h('button', { type: 'button', class: 'small', 'data-key': `traffic-${m}`, 'data-minutes': m, 'aria-pressed': String(m === Traffic.minutes), onclick: () => trafficWindow(m) }, t('trafficMinutes')(m)))),
    h('span', { id: 'traffic-state', class: failed ? 'failing' : '' }, calls
      ? [t('trafficCalls')(calls), failed && t('trafficFailed')(failed)].filter(Boolean).join(' · ')
      : `${t('trafficNone')(report.minutes)} ${t('trafficSince')(countingFor(report.seconds))}`),
    Traffic.error && h('span', { class: 'failing' }, t('trafficError')),
    stopping,
    h('span', { class: 'spacer' }),
    h('button', { type: 'button', class: 'small', id: 'traffic-clear', 'data-key': 'traffic-clear', onclick: () => pollTraffic(true) }, t('trafficClear')),
    off,
    report.dropped > 0 && h('p', { class: 'hint failing' }, t('trafficDropped')(report.dropped)),
    h('p', { class: 'hint traffic-key' }, t('trafficKey')),
    calls > 0 && inLanes() && lanesNote(),
    about];
}

/** Called on every render, before the views draw. */
function trafficSync() {
  const strip = $('traffic');
  const ask = $('traffic-ask');
  const saved = !!preview && trafficSaved();
  const staged = !!preview?.view.settings.traffic;
  if (!saved) {
    clearTimeout(Traffic.timer);
    Object.assign(Traffic, { report: null, error: false, seen: '', stale: false, asking: false, timer: 0, generation: Traffic.generation + 1 });
  }
  const live = saved && !!Traffic.report?.enabled;
  // The labels change how wide the drawing is.
  if (live !== Traffic.live) G.fitted = false;
  Traffic.live = live;
  const model = live && graphModel();
  const placed = live
    ? { ...placeTraffic(model, Traffic.report.rows), ...placeLanes(model, Traffic.report.rows, Traffic.report.chains) }
    : { byEdge: new Map(), unplaced: [], byLane: new Map(), direct: new Set(), rest: null };
  Object.assign(Traffic, placed, { most: Math.max(1, ...[...placed.byEdge.values()].map(c => c.calls)) });

  ask.hidden = !preview || saved || staged;
  ask.textContent = t('trafficOff');
  strip.hidden = !preview || (!saved && !staged);
  strip.className = saved && staged ? '' : 'pending';
  // A refresh may rebuild the strip alone: keep the keyboard on its button.
  const focused = strip.contains(document.activeElement) && document.activeElement.dataset.key;
  strip.replaceChildren(...(strip.hidden ? [] : trafficStrip(staged, saved).filter(Boolean)));
  if (focused) strip.querySelector(`[data-key="${focused}"]`)?.focus({ preventScroll: true });
  if (saved && !Traffic.timer && !Traffic.asking) Traffic.timer = setTimeout(pollTraffic, Traffic.seen ? 3000 : 0);
}

$('traffic-ask').addEventListener('click', enableTraffic);
document.addEventListener('pointerdown', () => { Traffic.held = true; }, true);
for (const type of ['pointerup', 'pointercancel', 'dragend']) document.addEventListener(type, () => { Traffic.held = false; }, true);
document.addEventListener('visibilitychange', () => { if (!document.hidden && trafficSaved()) pollTraffic(); });
