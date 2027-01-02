'use strict';
/* Backup order: which members of a router go first and which only when those cannot
   answer. Native routing says it with provider group priorities, which the plugin
   writes; here there are only levels. Both views open the same editor. */

Object.assign(T.en, {
  menuLevels: 'Backup order…', orderTitle: 'Backup order', changeOrder: 'Change backup order…', addBackup: 'Add a backup…',
  firstChoice: 'First choice', backupN: i => `Backup ${i}`, backups: n => (n === 1 ? '1 backup' : `${n} backups`),
  firstHint: 'Requests go here first.', nextHint: 'Used only when everything above cannot answer.',
  takeTurns: 'These take turns.',
  mayNotRotate: 'These are stored in different places: with some routing strategies only one of them gets requests.',
  noBackupTurns: 'No backup: all members take turns.', noBackupOne: m => `No backup: if ${m} cannot answer, requests fail.`,
  orderDialog: r => `Backup order of ${r}`, up: 'Up', down: 'Down', upLabel: l => `Move ${l} up`, downLabel: l => `Move ${l} down`,
  level: 'Level', newLevel: 'A new backup, after the others', dontAdd: 'Do not add',
  addLabel: 'Add a backup', chooseModel: 'Choose a model or router', addAsBackup: 'Add',
  flatten: 'No backup: everyone takes turns', stageOrder: 'Stage this order',
  noChange: 'Nothing to change yet: move a member or add a backup.', checking: 'Working out the changes…',
  planTitle: 'What will change', stagedOrder: r => `Staged: backup order of ${r}. Nothing is saved until you apply.`,
  planGroup: (g, p) => `New routing group “${g}” (priority ${p}): a provider entry that is this proxy calling itself. Your first client key, if the config has one, is copied into it.`,
  planPriority: (g, a, b) => `Group “${g}”: priority ${a} → ${b}.`,
  planAdd: (m, g) => `${m} is added, stored in ${g}.`,
  planMove: (m, a, b) => `${m} moves from ${a} to ${b}.`,
  planByName: (m, by) => `${m} is then called by its name, so any of these can answer it: ${by}.`,
  whenTitle: 'When the next level takes over',
  whenMoves: 'On a rate limit (429), a server error (5xx), a refused or unpaid account (401–403), a model that is not found (404), or a disabled account or provider. The same request goes to the next level.',
  whenStays: 'A bad request (400, 413, 422) is answered with the error. No backup is tried, unless the error says that the model is not supported.',
  whenReturns: 'After a failure the proxy may leave that choice out for a while before using it again: about a minute after a server error; after a rate limit, as long as the provider asks (starting at a few seconds if it does not say); and much longer, half an hour or more, after a refused account or a model that is not found. In a routing group it may also skip a healthy model that you put where another one failed. When your change could run into that, Apply saves twice so that the proxy forgets the failure. The review tells you when it will, and when it cannot.',
  whenAffinity: ttl => `Session affinity is on: a conversation that moved to a backup stays there after the first choice recovers, until it has been idle for ${ttl}. New conversations use the first choice.`,
  whenLimit: n => `This proxy tries at most ${n} ${n === 1 ? 'account' : 'accounts'} per request (routing.retry.max-retry-credentials), so a deeper backup may not be reached by the same request.`,
});
Object.assign(T.es, {
  menuLevels: 'Orden de respaldo…', orderTitle: 'Orden de respaldo', changeOrder: 'Cambiar el orden de respaldo…', addBackup: 'Añadir un respaldo…',
  firstChoice: 'Primera opción', backupN: i => `Respaldo ${i}`, backups: n => (n === 1 ? '1 respaldo' : `${n} respaldos`),
  firstHint: 'Las peticiones van primero aquí.', nextHint: 'Solo se usa cuando nada de lo anterior puede responder.',
  takeTurns: 'Estos se turnan.',
  mayNotRotate: 'Están guardados en sitios distintos: con algunas estrategias de enrutado solo uno de ellos recibe peticiones.',
  noBackupTurns: 'Sin respaldo: todos los miembros se turnan.', noBackupOne: m => `Sin respaldo: si ${m} no puede responder, las peticiones fallan.`,
  orderDialog: r => `Orden de respaldo de ${r}`, up: 'Subir', down: 'Bajar', upLabel: l => `Subir ${l}`, downLabel: l => `Bajar ${l}`,
  level: 'Nivel', newLevel: 'Un respaldo nuevo, después de los demás', dontAdd: 'No añadir',
  addLabel: 'Añadir un respaldo', chooseModel: 'Elige un modelo o router', addAsBackup: 'Añadir',
  flatten: 'Sin respaldo: todos se turnan', stageOrder: 'Dejar pendiente este orden',
  noChange: 'Aún no cambia nada: mueve un miembro o añade un respaldo.', checking: 'Calculando los cambios…',
  planTitle: 'Qué va a cambiar', stagedOrder: r => `Pendiente: orden de respaldo de ${r}. No se guarda nada hasta aplicar.`,
  planGroup: (g, p) => `Grupo de enrutado nuevo «${g}» (prioridad ${p}): una entrada de proveedor que es este proxy llamándose a sí mismo. Se copia en él tu primera clave de cliente, si la configuración tiene alguna.`,
  planPriority: (g, a, b) => `Grupo «${g}»: prioridad ${a} → ${b}.`,
  planAdd: (m, g) => `Se añade ${m}, guardado en ${g}.`,
  planMove: (m, a, b) => `${m} pasa de ${a} a ${b}.`,
  planByName: (m, by) => `A ${m} se le llamará entonces por su nombre, así que puede responder cualquiera de estos: ${by}.`,
  whenTitle: 'Cuándo entra el siguiente nivel',
  whenMoves: 'Con un límite de uso (429), un error del servidor (5xx), una cuenta rechazada o sin pago (401–403), un modelo que no se encuentra (404) o una cuenta o proveedor desactivados. La misma petición pasa al siguiente nivel.',
  whenStays: 'Una petición mal formada (400, 413, 422) se responde con el error. No se prueba ningún respaldo, salvo que el error diga que el modelo no está admitido.',
  whenReturns: 'Tras un fallo, el proxy puede dejar fuera esa opción un rato antes de volver a usarla: cerca de un minuto tras un error del servidor; tras un límite de uso, lo que pida el proveedor (empezando por unos segundos si no lo dice); y mucho más, media hora o más, tras una cuenta rechazada o un modelo que no se encuentra. En un grupo de enrutado también puede saltarse un modelo sano que pongas donde otro falló. Cuando tu cambio pueda toparse con eso, «Aplicar» guarda dos veces para que el proxy olvide el fallo. La revisión avisa de cuándo lo hará y de cuándo no puede.',
  whenAffinity: ttl => `La afinidad de sesión está activada: una conversación que pasó a un respaldo se queda en él aunque la primera opción se recupere, hasta que lleve ${ttl} sin actividad. Las conversaciones nuevas usan la primera opción.`,
  whenLimit: n => `Este proxy prueba como mucho ${n} ${n === 1 ? 'cuenta' : 'cuentas'} por petición (routing.retry.max-retry-credentials), así que la misma petición puede no llegar a un respaldo más profundo.`,
});

ERRORES.unshift(
  [/(\S+) and (\S+) cannot share a level: their priority is set by their provider/, '$1 y $2 no pueden compartir nivel: su prioridad la fija su proveedor'],
  [/(\S+) cannot go there: its priority is set by (its|their) provider/, '$1 no puede ir ahí: su prioridad la fija su proveedor'],
  [/the (\S+) login renames (\S+) to (\S+), so a routing group cannot call it by its name/, 'la cuenta $1 renombra $2 a $3, así que un grupo de enrutado no puede llamarlo por su nombre'],
);

/** Whether the proxy takes `m` into account when choosing. */
const inOrder = (view, m) => m.enabled && m.status !== 'ignored' && !(m.list.kind === 'compat' && view.groups[m.list.group].disabled);

/** The members of `router` by level, first choice first. */
function levelsOf(router, view = preview.view) {
  const used = router.members.filter(m => inOrder(view, m));
  return [...new Set(used.map(m => m.priority))].sort((a, b) => b - a).map(p => used.filter(m => m.priority === p));
}

const levelName = i => (i ? T[lang].backupN(i) : t('firstChoice'));
/** Only one list is sure to rotate its members, whatever the strategy. */
const turns = lists => t(new Set(lists.map(listId)).size > 1 ? 'mayNotRotate' : 'takeTurns');

/** The order of one router, readable at a glance, with the way to change it. */
function levelsSummary(r) {
  const levels = levelsOf(r);
  if (!levels.length) return null;
  return h('section', { class: 'order' },
    h('h3', {}, t('orderTitle')),
    levels.length > 1
      ? h('ol', { class: 'levels' }, levels.map((members, i) => h('li', { class: `level${i ? ' backup' : ''}` },
        h('strong', {}, levelName(i)), h('div', { class: 'break' }, members.map(m => m.name).join(' · ')),
        members.length > 1 && h('div', { class: 'hint' }, turns(members.map(m => m.list))))))
      : h('p', { class: 'muted' }, levels[0].length > 1 ? turnsSummary(levels[0]) : T[lang].noBackupOne(levels[0][0].name)),
    h('button', { type: 'button', class: 'act-levels', 'data-key': 'act-levels', onclick: () => editLevels(r.name) }, t(levels.length > 1 ? 'changeOrder' : 'addBackup')));
}
const turnsSummary = members => (new Set(members.map(m => listId(m.list))).size > 1 ? t('mayNotRotate') : t('noBackupTurns'));

/** Priority of each login channel: its best enabled account's, when not 0. */
function loginPriorities() {
  const out = {};
  for (const f of inventory.files) {
    const channel = lower(f.provider);
    if (!f.disabled && f.priority) out[channel] = Math.max(out[channel] ?? f.priority, f.priority);
  }
  return out;
}

const whereIn = (view, list) => (list.kind === 'oauth' ? `${t('login')}: ${list.channel}` : `${t('group')}: ${view.groups[list.group].name || `#${list.group + 1}`}`);

/** What a name was before the staged renames. */
const formerName = name => ops.filter(o => o.op === 'rename_router')
  .reduceRight((now, o) => (lower(o.to) === lower(now) ? o.router : now), name);

/** In plain words, what turns the view `before` into `after` for `router`. `former`
    gives the name something had in `before`. */
function planLines(before, after, router, former = name => name) {
  const lines = [];
  for (const g of after.groups) {
    const old = before.groups[g.index];
    if (!old) lines.push(T[lang].planGroup(g.name, g.priority));
    else if (old.priority !== g.priority) lines.push(T[lang].planPriority(g.name, old.priority, g.priority));
  }
  const members = (view, name) => view.routers.find(r => lower(r.name) === lower(name))?.members.filter(m => m.enabled) || [];
  const was = members(before, former(router));
  for (const m of members(after, router)) {
    const then = m.router ? former(m.name) : m.name;
    const same = was.filter(x => lower(x.name) === lower(then));
    if (same.some(x => listId(x.list) === listId(m.list))) continue;
    if (!same.length) lines.push(T[lang].planAdd(m.name, whereIn(after, m.list)));
    else {
      lines.push(T[lang].planMove(m.name, whereIn(before, same[0].list), whereIn(after, m.list)));
      if (same[0].list.kind === 'oauth' && m.sources.length > 1) lines.push(T[lang].planByName(m.name, m.sources.join(', ')));
    }
  }
  return lines;
}

/** What was observed on real requests; only what applies to these settings. */
function behaviour(settings) {
  return h('div', { class: 'behaviour' },
    settings.session_affinity && h('p', { class: 'alert', id: 'affinity-note' }, T[lang].whenAffinity(settings.session_affinity_ttl || '1h')),
    settings.max_retry_credentials > 0 && h('p', { class: 'alert', id: 'limit-note' }, T[lang].whenLimit(settings.max_retry_credentials)),
    h('h3', {}, t('whenTitle')),
    h('ul', {}, h('li', {}, t('whenMoves')), h('li', {}, t('whenStays')), h('li', {}, t('whenReturns'))));
}

/** For the review dialog: the new orders and what they take, above the diff. */
function orderReview(view) {
  const routers = [...new Set(ops.filter(o => o.op === 'set_levels').map(o => o.router))];
  const found = routers.map(name => view.routers.find(r => lower(r.name) === lower(name))).filter(Boolean);
  if (!found.length) return [];
  return [h('div', { id: 'order-review', class: 'plan' }, found.map(r => h('div', {},
    h('strong', {}, T[lang].orderDialog(r.name)),
    h('ul', {}, levelsOf(r, view).map((members, i) => h('li', {}, `${levelName(i)}: ${members.map(m => m.name).join(' · ')}`))),
    h('ul', {}, planLines(loaded.base, view, r.name, formerName).map(line => h('li', {}, line))))))];
}

async function editLevels(name) {
  const router = routerNamed(name);
  if (!router) return;
  const pick = m => ({ list: m.list, model: m.name, status: m.status });
  let levels = levelsOf(router).map(level => level.map(pick));
  let next = null;
  let problem = '';
  let asked = 0;

  const list = h('ol', { class: 'levels', id: 'levels' });
  const flatten = h('button', { type: 'button', class: 'small', id: 'no-backup', onclick: () => { levels = [levels.flat()]; changed('add-backup'); } }, t('flatten'));
  const add = h('select', { id: 'add-backup', 'data-focus': 'add-backup' });
  const addButton = h('button', {
    type: 'button', id: 'add-level',
    onclick: () => {
      if (!add.value) return;
      levels.push([{ list: null, model: add.value }]);
      changed('add-backup');
    },
  }, t('addAsBackup'));
  add.addEventListener('change', () => { addButton.disabled = !add.value; });
  const plan = h('div', { id: 'plan', class: 'plan', role: 'status' });

  const op = () => ({
    op: 'set_levels', router: router.name, base_url: routingUrl(), logins: loginPriorities(),
    groups: preview.view.groups.filter(g => g.points_here && g.editable && !g.disabled).map(g => g.index),
    levels: levels.map(level => level.map(({ list: from, model }) => (from ? { list: from, model } : { model }))),
  });

  const move = (member, from, to) => {
    levels[from] = levels[from].filter(m => m !== member);
    if (to === 'new') levels.push([member]);
    else levels[Number(to)].push(member);
    levels = levels.filter(level => level.length);
    changed(`level:${member.model}`);
  };
  const swap = (a, b, focus) => {
    [levels[a], levels[b]] = [levels[b], levels[a]];
    changed(focus);
  };

  /** Where each planned member ends up, to say whether a level is sure to rotate. */
  const listsOfLevel = level => {
    const after = next?.view.routers.find(r => lower(r.name) === lower(router.name));
    return level.map(m => after?.members.find(x => x.enabled && lower(x.name) === lower(m.model))?.list || m.list).filter(Boolean);
  };

  const arrow = (i, to, label, text, key) => h('button', {
    type: 'button', class: `small ${key}`, 'aria-label': label(levelName(i)), disabled: to < 0 || to >= levels.length,
    'data-focus': `${key}:${to}`, onclick: () => swap(i, to, `${key}:${to + (to - i)}`),
  }, text);

  const draw = () => {
    list.replaceChildren(...levels.map((members, i) => h('li', { class: `level${i ? ' backup' : ''}`, 'data-level': i },
      h('div', { class: 'row' }, h('strong', {}, levelName(i)), h('span', { class: 'spacer' }),
        levels.length > 1 && arrow(i, i - 1, T[lang].upLabel, `↑ ${t('up')}`, 'act-up'),
        levels.length > 1 && arrow(i, i + 1, T[lang].downLabel, `↓ ${t('down')}`, 'act-down')),
      h('p', { class: 'hint' }, t(i ? 'nextHint' : 'firstHint')),
      members.length > 1 && h('p', { class: 'hint turns' }, `⇄ ${turns(listsOfLevel(members))}`),
      h('ul', {}, members.map(m => {
        const where = h('select', { class: 'place', 'aria-label': `${t('level')}: ${m.model}`, 'data-focus': `level:${m.model}` },
          levels.map((_, j) => h('option', { value: j }, levelName(j))),
          (members.length > 1 || i < levels.length - 1) && h('option', { value: 'new' }, t('newLevel')));
        where.value = String(i);
        where.addEventListener('change', () => move(m, i, where.value));
        return h('li', { class: 'row', 'data-member': m.model },
          h('span', { class: 'name break' }, m.model),
          !m.list && h('span', { class: 'badge pending' }, t('isNew')),
          m.status && !['ok', 'router', 'upstream'].includes(m.status) && h('span', { class: `badge ${m.status}` }, T[lang].st[m.status]),
          h('span', { class: 'spacer' }),
          (levels.length > 1 || members.length > 1) && where,
          !m.list && h('button', {
            type: 'button', class: 'small act-unadd',
            onclick: () => { levels = levels.map(l => l.filter(x => x !== m)).filter(l => l.length); changed('add-backup'); },
          }, t('dontAdd')));
      })))));
    flatten.hidden = levels.length < 2;
    const used = new Set(levels.flat().map(m => lower(m.model)));
    const free = preview.view.available.filter(a => lower(a.name) !== lower(router.name) && !used.has(lower(a.name)))
      .sort((a, b) => b.router - a.router || a.name.localeCompare(b.name));
    add.replaceChildren(h('option', { value: '' }, t('chooseModel')),
      ...free.map(a => h('option', { value: a.name }, a.router ? `${a.name} (router)` : `${a.name} — ${a.sources.join(', ')}`)));
    addButton.disabled = true;
  };

  const showPlan = () => {
    const loops = levels.flat().filter(m => !m.list && wouldLoop(router.name, m.model));
    plan.replaceChildren(...[
      ...loops.map(m => h('p', { class: 'alert', id: 'loop-warning' }, T[lang].loopText(m.model, router.name))),
      next && !problem && h('h3', {}, t('planTitle')),
      next && !problem && h('ul', {}, planLines(preview.view, next.view, router.name).map(line => h('li', {}, line))),
      ...(next && !problem ? coolingNote(next) : []),
    ].filter(Boolean));
  };
  // The confirm button reads `problem`; tell the dialog to look again.
  const refresh = () => $('dialog').onchange?.();

  function changed(focus) {
    const turn = ++asked;
    next = null;
    problem = t('checking');
    draw();
    showPlan();
    if (focus) document.querySelector(`#dialog [data-focus="${CSS.escape(focus)}"]`)?.focus();
    refresh();
    askPreview({ ops: [...ops, op()] }).then(answer => {
      if (turn !== asked) return;
      next = answer;
      problem = answer.yaml === preview.yaml ? t('noChange') : '';
    }, e => {
      if (turn !== asked) return;
      problem = localize(e.message).replace(/^\d+ (?:(?:change|cambio) \d+: )?/, '');
    }).then(() => {
      if (turn !== asked) return;
      // The hint about taking turns depends on where the members end up.
      list.querySelectorAll('.level').forEach(el => {
        const line = el.querySelector('.turns');
        if (line) line.textContent = `⇄ ${turns(listsOfLevel(levels[el.dataset.level]))}`;
      });
      showPlan();
      refresh();
    });
  }

  draw();
  const shown = dialog(T[lang].orderDialog(router.name), [
    list, flatten,
    h('label', {}, t('addLabel'), h('span', { class: 'row' }, add, addButton)),
    plan, behaviour(preview.view.settings),
  ], t('stageOrder'), () => problem);
  changed();
  if (!await shown) { asked++; return; }
  asked++;
  G.selected = `r:${lower(router.name)}`;
  G.sheet = null;
  await stage(op(), () => T[lang].stagedOrder(router.name));
}
