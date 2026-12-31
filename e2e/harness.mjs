// An isolated proxy with fake upstreams, fake logins and dummy keys. Needs Node 22+.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DIR = path.resolve(process.env.RS_DEMO_DIR || path.join(ROOT, 'target/demo'));
export const PORT = Number(process.env.RS_PORT || 18480);
export const BASE = `http://127.0.0.1:${PORT}`;
export const MGMT_KEY = 'demo-management-key';
export const CLIENT_KEY = 'demo-client-key';
const UPSTREAM = PORT + 1;
const BIN = process.env.CLIPROXY_BIN || 'cliproxy';
export const CONFIG = path.join(DIR, 'config.yaml');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function config() {
  const fake = (name, models) => `    - name: ${name}
      base-url: http://127.0.0.1:${UPSTREAM}/v1
      keys:
        - api-key: demo-upstream-key
      models:
${models.map(([n, a]) => `        - name: ${n}\n          alias: ${a}`).join('\n')}
`;
  return `# Demo data only: every provider below is a fake server on this machine.
config-version: 8

server:
  host: 127.0.0.1
  port: ${PORT} # not the usual port

management:
  secret-key: ${MGMT_KEY}

access:
  api-keys:
    - ${CLIENT_KEY}

oauth:
  auth-dir: ${path.join(DIR, 'auth')}
  model-alias:
    kimi:
      # the login's own router name
      - name: kimi-k2.5
        alias: router-kimi
        fork: true
        force-mapping: true

routing:
  strategy: round-robin # between credentials
  cooldown:
    disable-cooling: true # so simulated failures do not linger

plugins:
  enabled: true
  dir: ${path.join(DIR, 'plugins')}
  configs:
    router-studio:
      enabled: true

api-keys:
  openai-compatibility:
    - name: hub
      base-url: http://127.0.0.1:${PORT}/v1
      keys:
        - api-key: ${CLIENT_KEY}
      models:
        # daily driver
        - name: router-claude
          alias: router-main
        - name: router-gemini # fast one
          alias: router-main
        # parked until the quota resets
        # - name: router-kimi
        #   alias: router-main
        - name: fake-claude
          alias: router-claude
        - name: fake-gemini
          alias: router-gemini
        - name: fake-codex
          alias: router-codex
        - name: retired-model
          alias: router-codex
    - name: hub-fallback
      priority: -1 # used only when "hub" cannot answer
      base-url: http://127.0.0.1:${PORT}/v1
      keys:
        - api-key: ${CLIENT_KEY}
      models: []
${fake('fake-anthropic', [['claude-demo', 'fake-claude']])}${fake('fake-google', [['gemini-demo', 'fake-gemini']])}${fake('fake-openai', [['codex-demo', 'fake-codex'], ['reserve-demo', 'fake-reserve']])}
# end of the demo file
`;
}

/** A fake OpenAI-compatible upstream that answers with the model it was asked for. */
function upstream() {
  const failing = new Set();
  // Status to answer for a model, when a plain failure is not enough.
  const answers = new Map();
  const hanging = new Set();
  const seen = [];
  const bodies = [];
  const said = { failure: 'fake failure' };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      let model = '';
      try { const parsed = JSON.parse(body); model = parsed.model; bodies.push(parsed); } catch { /* not a chat request */ }
      seen.push(model);
      if (hanging.has(model)) return; // never answers; stop() closes the connection
      const status = answers.get(model) ?? (failing.has(model) ? 500 : 200);
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(status !== 200 ? { error: { message: said.failure } } : {
        id: 'demo', object: 'chat.completion', created: 0, model,
        choices: [{ index: 0, message: { role: 'assistant', content: model }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }));
    });
  });
  return { server, failing, answers, hanging, seen, bodies, said };
}

export async function start(custom, { plugin = true } = {}) {
  const so = path.join(path.resolve(ROOT, process.env.CARGO_TARGET_DIR || 'target'), 'release/librouter_studio.so');
  if (!fs.existsSync(so)) throw new Error('run `cargo build --release` first');
  // Only ever wipe a folder this harness created.
  const marker = path.join(DIR, '.router-studio-demo');
  if (fs.existsSync(DIR) && fs.readdirSync(DIR).length && !fs.existsSync(marker)) {
    throw new Error(`${DIR} is not empty and was not created by the demo; choose another RS_DEMO_DIR`);
  }
  // The processes of a browser that was just closed can still be writing their
  // profile in here.
  fs.rmSync(DIR, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(marker, '');
  for (const d of ['auth', 'plugins', 'home', 'tmp']) fs.mkdirSync(path.join(DIR, d), { recursive: true });
  if (plugin) fs.copyFileSync(so, path.join(DIR, 'plugins/router-studio.so'));
  fs.writeFileSync(path.join(DIR, 'auth/kimi-demo.json'), JSON.stringify({
    type: 'kimi', access_token: 'demo-fake-token', base_url: `http://127.0.0.1:${UPSTREAM}/kimi`, expired: '2099-01-01T00:00:00Z',
  }));
  fs.writeFileSync(CONFIG, custom ? custom(config()) : config());

  const fake = upstream();
  await new Promise((resolve, reject) => fake.server.once('error', reject).listen(UPSTREAM, '127.0.0.1', resolve));
  const log = fs.openSync(path.join(DIR, 'proxy.log'), 'w');
  const proxy = spawn(BIN, ['--local-model', '--config', CONFIG], {
    cwd: DIR,
    env: { PATH: process.env.PATH, HOME: path.join(DIR, 'home'), TMPDIR: path.join(DIR, 'tmp') },
    stdio: ['ignore', log, log],
  });
  let exited = false;
  proxy.on('exit', () => (exited = true));
  const stop = async () => {
    if (!exited) {
      const gone = new Promise((r) => proxy.once('exit', r));
      proxy.kill();
      await gone;
    }
    fake.server.closeAllConnections();
    fake.server.close();
  };

  const api = async (url, { key = MGMT_KEY, ...options } = {}) =>
    fetch(BASE + url, { ...options, headers: { authorization: `Bearer ${key}`, ...options.headers } });
  for (let i = 0; ; i++) {
    if (exited || i > 100) { await stop(); throw new Error(`proxy did not start; see ${DIR}/proxy.log`); }
    try { if ((await api('/v1/models', { key: CLIENT_KEY })).ok) break; } catch { /* not listening yet */ }
    await sleep(100);
  }
  await sleep(500);

  /** Ask for `model` n times; returns the upstream models that answered. */
  const chat = async (model, n = 1) => {
    const out = [];
    for (let i = 0; i < n; i++) {
      const res = await api('/v1/chat/completions', {
        key: CLIENT_KEY, method: 'POST', signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ model, messages: [{ role: 'user', content: 'hi' }] }),
      });
      const body = await res.json();
      out.push(res.ok ? body.choices[0].message.content : `HTTP ${res.status}`);
    }
    return out;
  };
  return { api, chat, stop, fake };
}
