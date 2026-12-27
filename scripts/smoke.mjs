// Protocol smoke test: start the MCP server over stdio and verify initialize,
// tools/list and tools/call(status). tools/list never touches es.exe, and status
// reports missing Everything gracefully, so this runs on CI without Everything.
//
//   node scripts/smoke.mjs

import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SERVER = join(HERE, '..', 'server', 'mcp-server.mjs');

const child = spawn(process.execPath, [SERVER], {
  stdio: ['pipe', 'pipe', 'pipe'],
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
});
let buffer = '';
const waiters = new Map();
const logs = [];

child.stdout.setEncoding('utf8');
child.stdout.on('data', (chunk) => {
  buffer += chunk;
  let index;
  while ((index = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    if (!line) continue;
    let message;
    try { message = JSON.parse(line); } catch { continue; }
    if (message.id !== undefined && waiters.has(message.id)) {
      waiters.get(message.id)(message);
      waiters.delete(message.id);
    }
  }
});
child.stderr.setEncoding('utf8');
child.stderr.on('data', (chunk) => logs.push(chunk.trim()));
child.on('error', (error) => { logs.push(String(error)); });

const call = (id, method, params) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${method}`)), 20000);
    waiters.set(id, (message) => { clearTimeout(timer); resolve(message); });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });

const checks = [];
const check = (name, ok, detail = '') => {
  checks.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

try {
  const init = await call(1, 'initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'smoke', version: '0' },
  });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  check('initialize returns serverInfo.name=everything', init.result?.serverInfo?.name === 'everything');
  check('initialize keeps a supported protocol version', init.result?.protocolVersion === '2024-11-05', String(init.result?.protocolVersion));

  const list = await call(2, 'tools/list', {});
  const names = (list.result?.tools ?? []).map((tool) => tool.name).sort();
  const expected = ['cli', 'count', 'export', 'search', 'show', 'status'];
  check('tools/list returns all six tools', JSON.stringify(names) === JSON.stringify(expected), names.join(','));

  const status = await call(3, 'tools/call', { name: 'status', arguments: {} });
  const text = status.result?.content?.[0]?.text ?? '';
  check('status answers without throwing', status.result?.isError !== true && text.includes('es_path:'), text.split('\n')[0]);

  const bad = await call(4, 'tools/call', { name: 'search', arguments: { query: '*', files_only: true, folders_only: true } });
  check('conflicting filters are rejected', bad.result?.isError === true, bad.result?.content?.[0]?.text ?? '');
} catch (error) {
  check('protocol round-trip', false, String(error?.message ?? error));
} finally {
  child.kill();
}

const failed = checks.filter((entry) => !entry.ok);
if (failed.length > 0) {
  if (logs.length > 0) console.error('\nserver stderr:\n' + logs.join('\n'));
  process.exit(1);
}
console.log('\nall smoke checks passed');
