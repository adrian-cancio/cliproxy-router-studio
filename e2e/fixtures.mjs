// Comment preservation through a real host: apply edits to the comment-heavy fixture
// (and a legacy-layout one) with the plugin and the management API, then compare the
// stored file with the preview.
import fs from 'node:fs';
import path from 'node:path';
import { CLIENT_KEY, CONFIG, DIR, PORT, ROOT, sleep, start } from './harness.mjs';

const compat = { kind: 'compat', group: 0 };
const login = (channel) => ({ kind: 'oauth', channel });
const off = (router, model) => ({ op: 'set_member', list: compat, router, model, enabled: false });
const on = (router, model) => ({ op: 'set_member', list: compat, router, model, enabled: true });
/** A `set_levels` step: `arrange` gets the members in use, first choice first. */
const order = (router, arrange) => (view) => {
  const members = view.routers.find((r) => r.name === router).members
    .filter((m) => m.enabled && m.status !== 'ignored' && !(m.list.kind === 'compat' && view.groups[m.list.group].disabled))
    .sort((a, b) => b.priority - a.priority)
    .map((m) => ({ list: m.list, model: m.name }));
  return [{
    op: 'set_levels', router, base_url: `http://127.0.0.1:${PORT}/v1`,
    groups: view.groups.filter((g) => g.points_here && g.editable && !g.disabled).map((g) => g.index),
    levels: arrange(members).filter((level) => level.length),
  }];
};
const steps = [
  ['add', [{ op: 'add_member', list: compat, router: 'core-router', model: 'grok-4.7' }]],
  ['disable member', [{ op: 'set_member', list: compat, router: 'core-router', model: 'core-router-gemini', enabled: false }]],
  ['enable member', [{ op: 'set_member', list: compat, router: 'core-router', model: 'core-router-gemini', enabled: true }]],
  ['disable router', [{ op: 'set_router', router: 'core-router-fb', enabled: false }]],
  ['enable router', [{ op: 'set_router', router: 'core-router-fb', enabled: true }]],
  ['rename', [{ op: 'rename_router', router: 'core-router-claude', to: 'brain', references: [0] }]],
  ['remove member', [{ op: 'remove_member', list: compat, router: 'core-router', model: 'grok-4.7' }]],
  // Every position of a list (first, middle, last, all), with unrelated saves between.
  ...['claude', 'codex', 'gemini'].map((m) => [`disable fb ${m}`, [off('core-router-fb', m === 'claude' ? 'brain' : `core-router-${m}`)]]),
  ['disable last', [off('core-router-fb', 'grok-4.7')]],
  ['unrelated save 1', [{ op: 'set_group', group: 1, priority: 1 }]],
  ['unrelated save 2', [{ op: 'set_group', group: 1, priority: 2 }]],
  ['enable first', [on('core-router-fb', 'brain')]],
  ['enable last', [on('core-router-fb', 'grok-4.7')]],
  ['enable middle', [on('core-router-fb', 'core-router-gemini')]],
  ['enable other', [on('core-router-fb', 'core-router-codex')]],
  ['replace in place', [{ op: 'replace_member', list: compat, router: 'core-router-fb', model: 'grok-4.7', to_list: compat, to: 'grok-4.8' }]],
  ['replace across lists', [{ op: 'replace_member', list: login('codex'), router: 'core-router-codex', model: 'gpt-5.5', to_list: compat, to: 'grok-4.7' }]],
  ['empty a router', [{ op: 'remove_member', list: login('claude'), router: 'brain', model: 'claude-opus-5' }]],
  ['empty an inline list', [{ op: 'remove_member', list: login('antigravity'), router: 'core-router-gemini', model: 'gemini-3-pro' }]],
  ['unrelated save 3', [{ op: 'set_group', group: 1, priority: 3 }]],
  ['rename an empty router', [{ op: 'rename_router', router: 'brain', to: 'claude-pool', references: [0] }]],
  ['fill it again', [{ op: 'add_member', list: login('claude'), router: 'claude-pool', model: 'claude-sonnet-5' }]],
  ['delete an empty router', [{ op: 'delete_router', router: 'core-router-gemini', drop_references: [0] }]],
  // Backup order, computed from the members there are by then.
  ['backup order', order('core-router-fb', ([first, ...rest]) => [[first], rest])],
  ['reorder backups', order('core-router-fb', (all) => [[all.at(-1)], [all[0]], all.slice(1, -1)])],
  ['no backup', order('core-router-fb', (all) => [all])],
  ['a new backup for a login', order('claude-pool', (all) => [all, [{ model: 'grok-4.7' }]])],
];
const comments = (t) => t.split('\n').filter((l) => l.includes('#')).map((l) => l.slice(l.indexOf('#')).trim()).sort();
const lines = (t) => t.split('\n').map((l) => l.trim()).filter(Boolean).join('\n');

const fixture = fs.readFileSync(path.join(ROOT, 'tests/fixtures/two-level.yaml'), 'utf8')
  .replaceAll('8317', String(PORT))
  .replaceAll('dummy-client-key', CLIENT_KEY)
  .replace('dummy-management-key', 'demo-management-key')
  .replace('~/auth', path.join(DIR, 'auth'))
  .replace('api-keys:\n  openai-compatibility:', `plugins:\n  enabled: true\n  dir: ${path.join(DIR, 'plugins')}\n  configs:\n    router-studio:\n      enabled: true\n\napi-keys:\n  openai-compatibility:`);
const legacy = `# legacy layout
port: ${PORT} # flat keys
api-keys:
  - ${CLIENT_KEY}
remote-management:
  secret-key: demo-management-key
plugins:
  enabled: true
  dir: ${path.join(DIR, 'plugins')}
  configs:
    router-studio:
      enabled: true
openai-compatibility:
  - name: hub
    base-url: http://127.0.0.1:${PORT}/v1
    api-key-entries:
      - api-key: ${CLIENT_KEY}
    models:
      # parked
      - name: one
        alias: mix
      - name: two
        alias: mix
`;

let failed = 0;
for (const [label, config, plan] of [
  ['two-level', fixture, steps],
  ['legacy', legacy, [['add', [{ op: 'add_member', list: compat, router: 'mix', model: 'three' }]]]],
]) {
  const proxy = await start(() => config);
  try {
    const url = '/v8/management/config.yaml';
    const head = await proxy.api(url);
    const host = head.headers.get('x-cpa-version');
    console.log(`# ${label} on ${host}`);
    for (const [name, step] of plan) {
      const res = await proxy.api(url);
      const yaml = await res.text();
      const disk = await (await proxy.api('/v0/management/config.yaml')).text();
      const ops = typeof step !== 'function' ? step : step((await (await proxy.api('/v0/management/router-studio/preview', {
        method: 'POST', body: JSON.stringify({ yaml }),
      })).json()).view);
      const preview = await (await proxy.api('/v0/management/router-studio/preview', {
        method: 'POST', body: JSON.stringify({ yaml, disk, host_version: host, ops }),
      })).json();
      if (!preview.changed) throw new Error(`${name}: ${preview.error || 'nothing changed'}`);
      const put = await proxy.api(url, { method: 'PUT', headers: { 'if-match': res.headers.get('etag') }, body: preview.upload });
      await sleep(400);
      const stored = fs.readFileSync(CONFIG, 'utf8');
      const exact = stored === preview.yaml;
      const sameLines = lines(stored) === lines(preview.yaml);
      // What the stored file means, as the plugin reads it.
      const view = async (text) => (await (await proxy.api('/v0/management/router-studio/preview', {
        method: 'POST', body: JSON.stringify({ yaml: text }),
      })).json()).view.routers;
      const sameRouters = JSON.stringify(await view(stored)) === JSON.stringify(await view(preview.yaml));
      const kept = JSON.stringify(comments(stored)) === JSON.stringify(comments(preview.yaml));
      // cliproxy-rs stores the upload as is; the Go original reformats it.
      const ok = put.status === 200 && kept && sameRouters && (host.startsWith('cliproxy-rs') ? exact : true);
      if (!ok) failed++;
      console.log(`${ok ? 'ok' : 'not ok'} - ${name}: http ${put.status}, byte-exact ${exact}, same lines ${sameLines}, same comments ${kept}, same routers ${sameRouters}`);
      if (!ok) fs.writeFileSync(path.join(DIR, '..', `fail-${label}-${name.replace(' ', '-')}.yaml`), stored);
    }
  } finally {
    await proxy.stop();
  }
}
console.log(failed ? `${failed} step(s) differ from the preview` : 'all steps stored as previewed');
process.exitCode = failed ? 1 : 0;
