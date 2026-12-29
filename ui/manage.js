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

/** A nested router needs a routing group; offer to create one. */
async function needRoutingGroup() {
  if (routingLists().length) return false;
  await dialog(t('newGroup'), [h('p', {}, t('needGroup')), newGroupForm(() => $('dialog').close())], t('ok'));
  return true;
}

function listPicker(id, lists, router) {
  const where = h('select', { id }, lists.map(listOption));
  const best = obviousList(router, lists);
  if (best) where.value = listKey(best);
  return where;
}

/** One step: a router with its first member, listed inside `parent`. */
async function newNested(parent) {
  if (await needRoutingGroup()) return;
  const name = h('input', { id: 'new-name', maxlength: 200, autocomplete: 'off', autofocus: true });
  const where = h('select', { id: 'where' });
  const into = listPicker('into', routingLists(), parent);
  const list = searchList(candidates().filter(c => !c.router || !wouldLoop(parent, c.name)), candidateRow);
  list.onchange(item => {
    const valid = item ? listsFor(name.value.trim() || '\n', item.name) : [];
    const keep = where.value;
    where.replaceChildren(...valid.map(listOption));
    if (valid.some(l => listKey(l) === keep)) where.value = keep;
  });
  name.addEventListener('input', list.refresh);
  list.fill();
  const yes = await dialog(T[lang].nestedTitle(parent), [
    h('p', { class: 'hint' }, T[lang].nestedHint(parent)),
    h('label', {}, t('newName'), name),
    h('p', { class: 'field' }, t('firstMember')), ...list.nodes,
    h('label', {}, t('storedIn'), where),
    into.options.length > 1 ? h('label', {}, T[lang].intoParent(parent), into) : h('span', { hidden: true }, into),
  ], t('create'));
  if (!yes) return;
  const router = name.value.trim();
  const item = list.value();
  if (!router || !item || !where.value) { say(() => t('chooseFirst'), true); render(); return; }
  if (preview.view.available.some(a => lower(a.name) === lower(router)) || routerNamed(router) || lower(router) === lower(item.name)) {
    say(() => T[lang].taken(router), true);
    render();
    return;
  }
  G.selected = `r:${lower(router)}`;
  G.sheet = null;
  await stage([
    { op: 'add_member', list: JSON.parse(where.value), router, model: item.name },
    { op: 'add_member', list: JSON.parse(into.value), router: parent, model: router },
  ], () => T[lang].stagedNested(router, parent));
}

/** Put a router that exists inside `parent`; choices that would loop are refused. */
async function addExisting(parent) {
  if (await needRoutingGroup()) return;
  const mine = routerNamed(parent)?.members || [];
  const items = preview.view.routers.filter(r => lower(r.name) !== lower(parent)).map(r => ({
    name: r.name, router: true,
    blocked: mine.some(m => lower(m.name) === lower(r.name)) ? t('inside') : wouldLoop(parent, r.name) ? t('wouldLoop') : '',
  })).sort((a, b) => !!a.blocked - !!b.blocked);
  const list = searchList(items, c => [icon('router'), h('span', { class: 'name' }, c.name), h('span', { class: 'muted' }, c.blocked)]);
  list.fill();
  const yes = await dialog(T[lang].existingTitle(parent), [...list.nodes, items.length ? '' : h('p', {}, t('noOther'))], t('add'));
  if (yes && list.value()) await addToRouter(parent, list.value().name);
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
    { id: 'rename', label: t('menuRename'), run: () => renameRouter(r.name) },
    { id: 'toggle', label: r.enabled ? t('disable') : t('enable'), run: () => stage({ op: 'set_router', router: r.name, enabled: !r.enabled }) },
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
