// Many random edits saved through a real host. After each save the stored file must
// mean exactly what was previewed: same routers, members and disabled members.
import fs from 'node:fs';
import { CONFIG, sleep, start } from './harness.mjs';

const STEPS = Number(process.env.RS_STEPS || 80);
let seed = Number(process.env.RS_SEED || 1);
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
const pick = (list) => list[random(list.length)];
const comments = (t) => t.split('\n').filter((l) => l.includes('#')).map((l) => l.slice(l.indexOf('#')).trim());

const proxy = await start();
let saved = 0;
let refused = 0;
try {
  const url = '/v8/management/config.yaml';
  const host = (await proxy.api(url)).headers.get('x-cpa-version');
  const preview = async (body) => (await (await proxy.api('/v0/management/router-studio/preview', {
    method: 'POST', body: JSON.stringify({ host_version: host, ...body }),
  })).json());
  const members = (view) => view.routers
    .flatMap((r) => r.members.map((m) => `${r.name}|${m.name}|${JSON.stringify(m.list)}|${m.enabled}`))
    .sort();

  for (let step = 0; step < STEPS; step++) {
    const res = await proxy.api(url);
    const yaml = await res.text();
    const disk = await (await proxy.api('/v0/management/config.yaml')).text();
    const { view } = await preview({ yaml });
    const hubs = view.groups.filter((g) => g.points_here).map((g) => ({ kind: 'compat', group: g.index }));
    const router = pick(view.routers);
    const member = router && pick(router.members);
    const target = member && { list: member.list, router: router.name, model: member.name };
    const kind = pick(['toggle', 'toggle', 'toggle', 'toggle', 'router', 'add', 'remove', 'replace']);
    const op = !member || kind === 'add'
      ? { op: 'add_member', list: pick(hubs), router: pick(['router-main', 'router-claude', 'extra']), model: pick(['fake-claude', 'fake-gemini', 'fake-codex', 'fake-reserve']) }
      : kind === 'toggle' ? { op: 'set_member', ...target, enabled: !member.enabled }
        : kind === 'replace' ? { op: 'replace_member', ...target, to_list: pick([member.list, ...hubs]), to: pick(['fake-claude', 'fake-gemini', 'fake-codex', 'fake-reserve']) }
        : kind === 'router' ? { op: 'set_router', router: router.name, enabled: !router.enabled }
          : { op: 'remove_member', ...target };
    const next = await preview({ yaml, disk, ops: [op] });
    if (next.error || !next.changed) { refused++; continue; }
    const put = await proxy.api(url, { method: 'PUT', headers: { 'if-match': res.headers.get('etag') }, body: next.upload });
    if (put.status !== 200) throw new Error(`step ${step}: PUT ${put.status} ${await put.text()} after ${JSON.stringify(op)}`);
    await sleep(30);
    const stored = fs.readFileSync(CONFIG, 'utf8');
    const read = await preview({ yaml: stored });
    const problems = [];
    if (JSON.stringify(members(read.view)) !== JSON.stringify(members(next.view))) problems.push('members differ');
    if (comments(stored).sort().join() !== comments(next.yaml).sort().join()) problems.push('comments differ');
    if (problems.length) {
      fs.writeFileSync(`${CONFIG}.before`, yaml);
      fs.writeFileSync(`${CONFIG}.wanted`, next.yaml);
      throw new Error(`step ${step} on ${host}: ${problems.join(', ')} after ${JSON.stringify(op)}; see ${CONFIG}*`);
    }
    saved++;
  }
  console.log(`ok - ${host}, seed ${process.env.RS_SEED || 1}: ${saved} saves stored as previewed, ${refused} refused or no-op`);
} finally {
  await proxy.stop();
}
