// Fake configs shaped like real setups, for the layout checks and screenshots.
import path from 'node:path';
import { CLIENT_KEY, DIR, PORT } from './harness.mjs';

const UPSTREAM = PORT + 1;
const member = (name, alias, off = false) => (off
  ? `        # - name: ${name}\n        #   alias: ${alias}\n`
  : `        - name: ${name}\n          alias: ${alias}\n`);

const provider = (name, models, extra = '') => `    - name: ${name}
${extra}      base-url: http://127.0.0.1:${UPSTREAM}/v1
      keys:
        - api-key: dummy-upstream-key
      models:
${models.map((m) => member(m, m)).join('')}`;

/** Keeps the server and plugin sections; no logins, one routing group and fake providers. */
function shape(full, hub, providers) {
  const head = full.slice(0, full.indexOf('oauth:'));
  const plugins = full.slice(full.indexOf('plugins:'), full.indexOf('api-keys:\n  openai'));
  return `${head}oauth:
  auth-dir: ${path.join(DIR, 'no-logins')}

${plugins}api-keys:
  openai-compatibility:
    - name: hub
      base-url: http://127.0.0.1:${PORT}/v1
      keys:
        - api-key: ${CLIENT_KEY}
      models:
${hub}${providers}
# end of the demo file
`;
}

/** Two top routers sharing three nested ones, some entries off and one provider off. */
export function twoTops(full) {
  const hub = [
    member('core-router-claude', 'core-router'),
    member('core-router-gemini', 'core-router', true),
    member('core-router-codex', 'core-router', true),
    member('core-router-claude', 'core-router-fb'),
    member('core-router-codex', 'core-router-fb'),
    member('core-router-gemini', 'core-router-fb'),
    member('grok-4.7', 'core-router-fb'),
    member('claude-opus-5-thinking-max', 'core-router-claude'),
    member('gemini-4-neon-xhigh', 'core-router-gemini'),
    member('gpt-6-codex-xhigh', 'core-router-codex'),
  ].join('');
  return shape(full, hub, provider('fake-anthropic', ['claude-opus-5-thinking-max'])
    + provider('fake-google', ['gemini-4-neon-xhigh'], '      disabled: true\n')
    + provider('fake-openai', ['gpt-6-codex-xhigh'])
    + provider('fake-grok', ['grok-4.7']));
}

export const LONG_NAME = 'antigravity-gemini-3-pro-preview-thinking-high-experimental-with-an-extremely-long-name';

/** Dozens of routers that share a handful of nested ones and models. */
export function dense(full) {
  const pools = ['claude', 'gemini', 'codex'].map((p) => member(`fake-${p}`, `pool-${p}`)).join('');
  const teams = Array.from({ length: 30 }, (_, i) => {
    const team = `team-${String(i).padStart(2, '0')}`;
    return member('pool-claude', team)
      + member(['pool-gemini', 'pool-codex'][i % 2], team, i % 5 === 0)
      + (i % 7 === 0 ? member(LONG_NAME, team) : '');
  }).join('');
  const supers = Array.from({ length: 5 }, (_, i) => [0, 1, 2].map((n) => member(`team-${String(i * 3 + n).padStart(2, '0')}`, `org-${i}`)).join('')).join('');
  const loop = member('loop-b', 'loop-a') + member('loop-a', 'loop-b') + member('fake-claude', 'loop-b');
  return shape(full, pools + teams + supers + loop,
    provider('fake-anthropic', ['fake-claude']) + provider('fake-google', ['fake-gemini']) + provider('fake-openai', ['fake-codex', LONG_NAME]));
}
