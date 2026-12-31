'use strict';
/* Creating and arranging routers: the actions menu and the nested-router dialogs.
   Both views use these, and they only stage the ordinary operations. */

Object.assign(T.en, {
  routerActions: n => `Actions for ${n}`, menuAdd: 'Add member…', menuNested: 'New nested router inside…',
  menuExisting: 'Add an existing router inside…', menuInto: 'Put this router inside another…', menuRename: 'Rename…',
  menuDelete: 'Delete…', menuLeave: p => `Remove from ${p}`,
  nestedTitle: p => `New nested router inside ${p}`, existingTitle: p => `Add an existing router inside ${p}`,
  nestedHint: p => `The new router is created with its first member and added to ${p}. Add more members afterwards.`,
  firstMember: 'First member', intoParent: p => `Add it to ${p} in`, newName: 'Name of the new router',
  taken: n => `${n} is already the name of a router or a model.`,
  wouldLoop: 'would create a loop', inside: 'already inside',
  loopTitle: 'This creates a loop', addAnyway: 'Add anyway',
  loopText: (child, parent) => `${child} already leads back to ${parent}. A request would call itself until it fails and can flood the proxy.`,
  noOther: 'There is no other router to add.',
  needGroupRouter: 'A router that contains other routers is stored in a routing group, which is this proxy calling itself; you create it once.',
  needGroupModel: 'A router that holds this model is stored in a routing group, which is this proxy calling itself; you create it once.',
  makeGroup: 'Create the routing group', makeGroupHint: 'It is staged with this change, to review or discard.',
  missing: list => `Still missing: ${list}.`, needName: 'a name', needMember: 'a member', needRouter: 'a router', needWhere: 'where to save it',
  badName: 'A name has at most 200 bytes and no control characters.',
  replaceTitle: (old, r) => `Replace ${old} in ${r}`, replaceHint: 'One change: the new model takes its place, switched on or off as it was.',
  replaced: (old, to, r) => `Staged: ${to} instead of ${old} in ${r}. Nothing is saved until you apply.`,
  channelTaken: (r, old, channel) => `${r} already uses ${old} from the ${channel} login, and a login alias holds one model per login. Replace it, or keep both by storing this one in a routing group.`,
  replaceInstead: old => `Replace ${old} instead`,
  stagedNested: (n, p) => `Staged: router ${n} inside ${p}. Nothing is saved until you apply.`,
});
Object.assign(T.es, {
  routerActions: n => `Acciones de ${n}`, menuAdd: 'Añadir miembro…', menuNested: 'Nuevo router anidado dentro…',
  menuExisting: 'Meter dentro un router que ya existe…', menuInto: 'Meter este router dentro de otro…', menuRename: 'Renombrar…',
  menuDelete: 'Borrar…', menuLeave: p => `Quitar de ${p}`,
  nestedTitle: p => `Nuevo router anidado dentro de ${p}`, existingTitle: p => `Meter un router existente dentro de ${p}`,
  nestedHint: p => `Se crea el router con su primer miembro y se añade a ${p}. Después puedes añadirle más miembros.`,
  firstMember: 'Primer miembro', intoParent: p => `Añadirlo a ${p} en`, newName: 'Nombre del router nuevo',
  taken: n => `${n} ya es el nombre de un router o de un modelo.`,
  wouldLoop: 'crearía un bucle', inside: 'ya está dentro',
  loopTitle: 'Esto crea un bucle', addAnyway: 'Añadir igualmente',
  loopText: (child, parent) => `${child} ya acaba llegando a ${parent}. Una petición se llamaría a sí misma hasta fallar y puede inundar el proxy.`,
  noOther: 'No hay ningún otro router que añadir.',
  needGroupRouter: 'Un router que contiene otros routers se guarda en un grupo de enrutado, que es este mismo proxy llamándose a sí mismo; se crea una sola vez.',
  needGroupModel: 'Un router con este modelo se guarda en un grupo de enrutado, que es este mismo proxy llamándose a sí mismo; se crea una sola vez.',
  makeGroup: 'Crear el grupo de enrutado', makeGroupHint: 'Queda pendiente junto con este cambio, para revisarlo o descartarlo.',
  missing: list => `Falta: ${list}.`, needName: 'un nombre', needMember: 'un miembro', needRouter: 'un router', needWhere: 'dónde guardarlo',
  badName: 'Un nombre tiene como mucho 200 bytes y ningún carácter de control.',
  replaceTitle: (old, r) => `Sustituir ${old} en ${r}`, replaceHint: 'Un solo cambio: el modelo nuevo ocupa su lugar, encendido o apagado como estaba.',
  replaced: (old, to, r) => `Pendiente: ${to} en lugar de ${old} en ${r}. No se guarda nada hasta aplicar.`,
  channelTaken: (r, old, channel) => `${r} ya usa ${old} de la cuenta ${channel}, y un alias de cuenta admite un solo modelo por cuenta. Sustitúyelo, o ten los dos guardando este en un grupo de enrutado.`,
  replaceInstead: old => `Sustituir ${old}`,
  stagedNested: (n, p) => `Pendiente: el router ${n} dentro de ${p}. No se guarda nada hasta aplicar.`,
});

const routerNamed = name => preview.view.routers.find(r => lower(r.name) === lower(name));

/** Would listing `child` inside `parent` make a request come back to itself? */
function wouldLoop(parent, child) {
  if (lower(parent) === lower(child)) return true;
  const byName = new Map(preview.view.routers.map(r => [lower(r.name), r]));
  return byName.has(lower(child)) && leadsTo(byName, lower(child), lower(parent));
}

/** Ask before staging a loop; true when there is none or the user insists. */
async function loopAccepted(parent, child) {
  if (!wouldLoop(parent, child)) return true;
  const answer = dialog(t('loopTitle'), [h('p', { class: 'alert', id: 'loop-warning' }, T[lang].loopText(child, parent))], t('addAnyway'));
  // The risky choice is never the one a stray Enter takes.
  $('confirm').className = 'danger';
  $('cancel').focus();
  return answer;
}

/** Lists that can name another router: only groups that call this proxy. */
const routingLists = () => destinations().filter(l => l.kind === 'compat');

/** The routing group that would be created; its index is where the proxy will add it. */
function plannedGroup() {
  const taken = new Set(preview.view.groups.map(g => lower(g.name)));
  let name = 'routers';
  for (let i = 2; taken.has(name); i++) name = `routers-${i}`;
  return { kind: 'compat', group: preview.view.groups.length, planned: name };
}

/** There is no routing group, and one could hold `model` in `router`. Not worth creating
    just to list again what the router already has. */
const couldGroup = (router, model) => !routingLists().length && lower(router) !== lower(model)
  && !routerNamed(router)?.members.some(m => lower(m.name) === lower(model))
  && preview.view.available.some(a => a.name === model);
const canHold = (router, model) => !!listsFor(router, model).length || couldGroup(router, model) || !!heldBy(router, model);

/** The member in the one place a login channel has in `router`, when `model` is from it too. */
function heldBy(router, model) {
  const mine = routerNamed(router)?.members || [];
  if (mine.some(m => lower(m.name) === lower(model))) return null;
  return mine.find(m => m.enabled && m.list.kind === 'oauth' && choices(m.list, router).some(c => c.name === model)) || null;
}

/** A name a routing group lists that nothing defines: giving it members makes it a router. */
const undefinedName = m => !m.router && m.list.kind === 'compat' && !m.sources.length && !!groupOf(m.list)?.points_here;

/** Why `model` cannot join the login alias, with the way to put it in the old one's place. */
function heldNote(router, replace) {
  let held = null;
  const why = h('p');
  const button = h('button', { type: 'button', id: 'replace-instead', onclick: () => replace(held) });
  const box = h('div', { id: 'channel-taken', class: 'need-group', hidden: true }, why, button);
  return {
    box,
    show(member) {
      held = member;
      box.hidden = !member;
      if (!member) return;
      why.textContent = T[lang].channelTaken(router, member.name, member.list.channel);
      button.textContent = T[lang].replaceInstead(member.name);
    },
  };
}

async function offerReplace(router, member, model) {
  let chosen = false;
  const note = heldNote(router, () => { chosen = true; $('cancel').click(); });
  note.show(member);
  await dialog(`${model} → ${router}`, [note.box], t('ok'));
  if (chosen) await replaceMember(router, member, model);
}

/** A routing group could hold `to` here, and there is none yet. */
const groupWouldHold = to => !routingLists().length && preview.view.available.some(a => a.name === to);

/** The lists that could hold `to` in the place of member `old`, the planned group included. */
function listsReplacing(router, old, to, planned = null) {
  const valid = listsNow(router, old, to);
  return !valid.length && planned && groupWouldHold(to) ? [planned] : valid;
}

function listsNow(router, old, to) {
  const others = (routerNamed(router)?.members || []).filter(x => x !== old);
  return destinations().filter(list => {
    const same = listId(list) === listId(old.list);
    if (same && lower(to) === lower(old.name)) return false;
    const here = others.filter(x => listId(x.list) === listId(list));
    if (here.some(x => lower(x.name) === lower(to))) return false;
    if (!same && list.kind === 'oauth' && here.some(x => x.enabled)) return false;
    return choices(list, router).some(c => c.name === to);
  });
}

/** Another model in a member's place, staged as one change. */
async function replaceMember(router, old, preferred = '') {
  const items = candidates().filter(c => lower(c.name) !== lower(router) && lower(c.name) !== lower(old.name)
    && (listsNow(router, old, c.name).length || groupWouldHold(c.name)));
  const list = searchList(items, candidateRow);
  const where = h('select', { id: 'where' });
  const warn = h('p', { class: 'alert', id: 'loop-warning', hidden: true });
  const update = () => {
    const item = list.value();
    const valid = item ? listsReplacing(router, old, item.name, offer.plan()) : [];
    // Within the same login channel unless that cannot hold it.
    fillLists(where, valid, valid.find(l => listId(l) === listId(old.list)));
    offer.show(!!item && !valid.length && groupWouldHold(item.name), item?.router);
    const loops = !!item && wouldLoop(router, item.name);
    warn.hidden = !loops;
    warn.textContent = loops ? T[lang].loopText(item.name, router) : '';
  };
  const offer = groupOffer(update);
  list.onchange(update);
  list.fill();
  if (preferred) list.choose(items.find(c => c.name === preferred));
  const yes = await dialog(T[lang].replaceTitle(old.name, router), [h('p', { class: 'hint' }, t('replaceHint')), ...list.nodes, h('label', {}, t('storedIn'), where), offer.box, warn], t('replace'),
    () => stillMissing([!list.value() && 'needMember', !where.value && 'needWhere']));
  if (!yes) return;
  const to = list.value().name;
  const toList = JSON.parse(where.value);
  if (!await loopAccepted(router, to)) return;
  if (G.selected?.startsWith('e:')) G.selected = `r:${lower(router)}`;
  G.sheet = null;
  const { planned, ...plain } = toList;
  const change = { op: 'replace_member', list: old.list, router, model: old.name, to_list: plain, to };
  await stage(planned ? [{ op: 'create_group', name: planned, base_url: routingUrl() }, change] : change,
    () => T[lang].replaced(old.name, to, router));
}
/** The lists that can take `model` in `router`, the planned group included. */
function listsWith(router, model, planned) {
  const valid = listsFor(router, model);
  return !valid.length && planned && couldGroup(router, model) ? [planned] : valid;
}

/** Offers, inside a dialog, the routing group an action needs; `plan()` is it once accepted. */
function groupOffer(changed) {
  let planned = null;
  const why = h('p');
  const box = h('div', { id: 'need-group', class: 'need-group', hidden: true }, why,
    h('button', { type: 'button', id: 'make-group', onclick: () => { planned = plannedGroup(); box.hidden = true; changed(); } }, t('makeGroup')),
    h('p', { class: 'hint' }, t('makeGroupHint')));
  return {
    box,
    plan: () => planned,
    show(needed, router) {
      box.hidden = !needed || !!planned;
      why.textContent = t(router ? 'needGroupRouter' : 'needGroupModel');
    },
  };
}

/** Fill a list select with `prefer` chosen, else the choice already made. */
function fillLists(where, lists, prefer) {
  const keep = where.value;
  where.replaceChildren(...lists.map(listOption));
  if (prefer) where.value = listKey(prefer);
  else if (lists.some(l => listKey(l) === keep)) where.value = keep;
}

/** Add members, creating first the planned group that any of them goes into. */
function addOps(...members) {
  const name = members.find(m => m.list.planned)?.list.planned;
  return [
    ...(name ? [{ op: 'create_group', name, base_url: routingUrl() }] : []),
    ...members.map(({ list: { planned, ...list }, router, model }) => ({ op: 'add_member', list, router, model })),
  ];
}

/** Why `name` cannot be given to a new router, else ''. */
function nameProblem(name, member = '') {
  if (!name) return '';
  if (new TextEncoder().encode(name).length > 200 || /\p{Cc}/u.test(name)) return t('badName');
  const used = routerNamed(name) || lower(name) === lower(member) || preview.view.available.some(a => lower(a.name) === lower(name));
  return used ? T[lang].taken(name) : '';
}

/** What a dialog still needs before it can be confirmed. */
function stillMissing(needs, problem = '') {
  const list = needs.filter(Boolean).map(t).join(', ');
  return [problem, list && T[lang].missing(list)].filter(Boolean).join(' ');
}

/** One step: a router with its first member, listed inside `parent`. */
async function newNested(parent) {
  const name = h('input', { id: 'new-name', maxlength: 200, autocomplete: 'off', autofocus: true });
  const where = h('select', { id: 'where' });
  const into = h('select', { id: 'into' });
  const intoRow = h('label', {}, T[lang].intoParent(parent), into);
  const list = searchList(candidates().filter(c => !c.router || !wouldLoop(parent, c.name)), candidateRow);
  const update = () => {
    const item = list.value();
    const planned = offer.plan();
    const groups = routingLists().length ? routingLists() : planned ? [planned] : [];
    fillLists(into, groups, into.value ? null : obviousList(parent, groups));
    intoRow.hidden = into.options.length < 2;
    fillLists(where, item ? listsWith(name.value.trim() || '\n', item.name, planned) : []);
    offer.show(!routingLists().length, true);
  };
  const offer = groupOffer(update);
  list.onchange(update);
  name.addEventListener('input', list.refresh);
  list.fill();
  const yes = await dialog(T[lang].nestedTitle(parent), [
    h('p', { class: 'hint' }, T[lang].nestedHint(parent)),
    h('label', {}, t('newName'), name),
    h('p', { class: 'field' }, t('firstMember')), ...list.nodes,
    h('label', {}, t('storedIn'), where), intoRow, offer.box,
  ], t('create'), () => stillMissing(
    [!name.value.trim() && 'needName', !list.value() && 'needMember', !(where.value && into.value) && 'needWhere'],
    nameProblem(name.value.trim(), list.value()?.name)));
  if (!yes) return;
  const router = name.value.trim();
  G.selected = `r:${lower(router)}`;
  G.sheet = null;
  await stage(addOps(
    { list: JSON.parse(where.value), router, model: list.value().name },
    { list: JSON.parse(into.value), router: parent, model: router },
  ), () => T[lang].stagedNested(router, parent));
}

/** Put a router that exists inside `parent`; choices that would loop are refused. */
async function addExisting(parent) {
  const mine = routerNamed(parent)?.members || [];
  const items = preview.view.routers.filter(r => lower(r.name) !== lower(parent)).map(r => ({
    name: r.name, router: true,
    blocked: mine.some(m => lower(m.name) === lower(r.name)) ? t('inside') : wouldLoop(parent, r.name) ? t('wouldLoop') : '',
  })).sort((a, b) => !!a.blocked - !!b.blocked);
  const list = searchList(items, c => [icon('router'), h('span', { class: 'name' }, c.name), h('span', { class: 'muted' }, c.blocked)]);
  const offer = groupOffer(() => {});
  offer.show(!routingLists().length, true);
  list.fill();
  const yes = await dialog(T[lang].existingTitle(parent), [...list.nodes, items.length ? '' : h('p', {}, t('noOther')), offer.box], t('add'),
    () => stillMissing([!list.value() && 'needRouter', !routingLists().length && !offer.plan() && 'needWhere']));
  if (yes) await addToRouter(parent, list.value().name, offer.plan());
}

/** Actions on one router; `parent` is the router it is being looked at inside. */
function routerActions(name, parent) {
  const r = routerNamed(name);
  if (!r) return [];
  const inParent = parent && routerNamed(parent)?.members.filter(m => lower(m.name) === lower(name));
  return [
    { id: 'add', label: t('menuAdd'), run: () => pickMember(r.name) },
    { id: 'nested', label: t('menuNested'), run: () => newNested(r.name) },
    { id: 'existing', label: t('menuExisting'), run: () => addExisting(r.name) },
    { id: 'into', label: t('menuInto'), run: () => addName(r.name, true) },
    levelsOf(r).length > 0 && { id: 'levels', label: t('menuLevels'), run: () => editLevels(r.name) },
    probeAction(r.name),
    { id: 'rename', label: t('menuRename'), run: () => renameRouter(r.name) },
    r.members.length > 0 && { id: 'toggle', label: r.enabled ? t('disable') : t('enable'), run: () => stage({ op: 'set_router', router: r.name, enabled: !r.enabled }) },
    inParent?.length && {
      id: 'leave', label: T[lang].menuLeave(parent),
      run: () => stage(inParent.map(m => ({ op: 'remove_member', list: m.list, router: routerNamed(parent).name, model: m.name }))),
    },
    { id: 'delete', label: t('menuDelete'), danger: true, run: () => deleteRouter(r.name) },
  ].filter(Boolean);
}

/** A small menu next to `anchor`: arrows move, Escape or a click outside closes. */
function openMenu(anchor, title, actions) {
  document.getElementById('menu')?.remove();
  let chosen = false;
  const menu = h('div', { id: 'menu', class: 'menu', popover: 'auto', role: 'menu', 'aria-label': title },
    h('p', { class: 'menu-title' }, title),
    actions.map(a => h('button', {
      type: 'button', role: 'menuitem', 'data-action': a.id, class: a.danger ? 'danger' : undefined,
      onclick: () => { chosen = true; menu.hidePopover(); anchor.focus({ preventScroll: true }); a.run(); },
    }, a.label)));
  const items = () => [...menu.querySelectorAll('[role="menuitem"]')];
  menu.addEventListener('keydown', e => {
    const at = items().indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items().length - 1 }[e.key];
    if (to !== undefined) items().at(to % items().length).focus();
    else if (e.key === 'Escape' || e.key === 'Tab') { menu.hidePopover(); anchor.focus(); }
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  menu.addEventListener('toggle', e => {
    if (e.newState !== 'closed') return;
    menu.remove();
    if (!chosen && document.activeElement === document.body) anchor.focus({ preventScroll: true });
  });
  document.body.append(menu);
  menu.showPopover();
  const at = anchor.getBoundingClientRect();
  const size = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(at.left, innerWidth - size.width - 8))}px`;
  menu.style.top = `${Math.max(8, at.bottom + size.height + 8 > innerHeight ? at.top - size.height - 4 : at.bottom + 4)}px`;
  items()[0]?.focus();
}
