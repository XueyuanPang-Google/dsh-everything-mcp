import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ToolError,
  SERVER_VERSION,
  buildFilterArgs,
  buildShowArgs,
  assertSafeCommandArgs,
  tokenizeQuery,
  parseTsv,
  formatSearchOutput,
  formatEmptySearchResult,
  locateEverythingExe,
  missingEverythingMessage,
  notRunningEverythingMessage,
  run,
  handleRequest,
} from '../server/mcp-server.mjs';

test('formatSearchOutput never splits a row and reports the emitted count', () => {
  const rows = Array.from({ length: 1000 }, (_, i) => [
    `C:\\Users\\example\\Documents\\project-${i}\\${'nested\\'.repeat(5)}report-${i}.pdf`,
  ]);
  const output = formatSearchOutput({ query: 'ext:pdf', total: 5000, offset: 0, header: ['Filename'], rows });
  assert.ok(output.length <= 8000, `output was ${output.length} chars`);
  const lines = output.split('\n');
  assert.match(lines[0], /^# Everything search: ext:pdf$/);
  const count = /^# total=5000 returned=(\d+) offset=0$/.exec(lines[1]);
  assert.ok(count, `unexpected header: ${lines[1]}`);
  assert.equal(lines[2], 'Filename');
  const data = lines.slice(3).filter((line) => !line.startsWith('# '));
  const notes = lines.slice(3).filter((line) => line.startsWith('# '));
  const returned = Number(count[1]);
  assert.equal(data.length, returned);
  assert.ok(returned > 0 && returned < rows.length);
  assert.ok(data.every((line) => line.endsWith('.pdf')), 'every emitted row must be complete');
  assert.ok(notes.some((line) => line.includes(`showing ${returned} of 1000 fetched rows`)));
  assert.ok(notes.some((line) => line.includes(`repeat with offset=${returned}`)));
});

test('formatSearchOutput keeps normal pages intact and pages by emitted count', () => {
  const small = formatSearchOutput({ query: 'a', total: 2, offset: 0, header: ['Filename'], rows: [['C:\\a.txt'], ['C:\\b.txt']] });
  assert.equal(small, '# Everything search: a\n# total=2 returned=2 offset=0\nFilename\nC:\\a.txt\nC:\\b.txt');
  const page = formatSearchOutput({ query: 'a', total: 150, offset: 50, header: ['Filename'], rows: Array.from({ length: 50 }, (_, i) => [`C:\\f${i}.txt`]) });
  const lines = page.split('\n');
  assert.match(lines[1], /returned=50 offset=50/);
  assert.ok(lines[lines.length - 1].includes('repeat with offset=100'));
});

test('empty search results distinguish past-the-end offsets from no matches', () => {
  assert.equal(formatEmptySearchResult('x', 0, 0), '# Everything search: x\n# no matching items (index reports 0 results)');
  assert.equal(formatEmptySearchResult('x', 10, 0), '# Everything search: x\n# no matching items');
  assert.equal(formatEmptySearchResult('x', 10, 10), '# Everything search: x\n# offset=10 is past the end: only 10 matching items, so valid offsets are 0-9');
  assert.equal(formatEmptySearchResult('x', 1, 5), '# Everything search: x\n# offset=5 is past the end: only 1 matching item, so valid offsets are 0-0');
  assert.equal(formatEmptySearchResult('x', 0, 5), '# Everything search: x\n# offset=5 cannot be used: the query matched nothing');
});

test('missing and stopped Everything get different actionable guidance', () => {
  const missing = missingEverythingMessage();
  assert.match(missing, /not installed/);
  assert.match(missing, /https:\/\/www\.voidtools\.com\/downloads\//);
  assert.match(missing, /EVERYTHING_EXE_PATH/);
  assert.doesNotMatch(missing, /\["-startup"\]/);

  const stopped = notRunningEverythingMessage('C:\\Program Files\\Everything\\Everything.exe');
  assert.match(stopped, /is installed at C:\\Program Files\\Everything\\Everything\.exe/);
  assert.match(stopped, /not running/);
  assert.match(stopped, /mcp__everything__cli/);
  assert.match(stopped, /\["-startup"\]/);

  assert.equal(locateEverythingExe({ candidates: ['Z:\\definitely-missing\\Everything.exe'], pathEnv: '' }), null);
});

test('files_only and folders_only cannot be combined', () => {
  assert.throws(() => buildFilterArgs({ files_only: true, folders_only: true }), (error) => error instanceof ToolError && /cannot both be true/.test(error.message));
  assert.deepEqual(buildFilterArgs({ files_only: true }), ['/a-d']);
  assert.deepEqual(buildFilterArgs({ folders_only: true }), ['/ad']);
  assert.deepEqual(buildFilterArgs({}), []);
});

test('installation, service and journal switches are refused', () => {
  const blocked = [
    '-uninstall-service', '-UNINSTALL-SERVICE', '-uninstall-folder-context-menu',
    '-install-service', '-install-client-service', '-setup', '-unsetup',
    '-stop-service', '-start-client-service', '-delete-usn-journal',
    '-create-usn-journal', '-enable-run-as-admin', '-disable-update-notification',
    '-uninstall-service=1',
  ];
  for (const arg of blocked) {
    assert.throws(() => assertSafeCommandArgs([arg]), ToolError, `expected ${arg} to be refused`);
  }
  assert.doesNotThrow(() => assertSafeCommandArgs(['-reindex', '-exit', '-save-db-now', '-startup', '-folders', 'D:\\data', '-new-window', '-search', 'todo']));
  assert.throws(() => buildShowArgs({ options: ['-uninstall-service'] }), ToolError);
  assert.throws(() => buildShowArgs({ options: ['-new-window -uninstall-service'] }), ToolError);
  assert.deepEqual(buildShowArgs({ options: ['-new-window', '-zoom 150'] }), ['-new-window', '-zoom', '150']);
});

test('tools/call refuses unsafe switches before starting Everything', async () => {
  const cli = await handleRequest({ method: 'tools/call', params: { name: 'cli', arguments: { args: ['-uninstall-service'] } } });
  assert.equal(cli.isError, true);
  assert.match(cli.content[0].text, /installation, services or journal/);
  const show = await handleRequest({ method: 'tools/call', params: { name: 'show', arguments: { options: ['-uninstall-folder-context-menu'] } } });
  assert.equal(show.isError, true);
  assert.match(show.content[0].text, /installation, services or journal/);
});

test('show validates sort names', () => {
  assert.deepEqual(buildShowArgs({ sort: 'size', sort_descending: true }), ['-sort', 'size', '-sort-descending']);
  assert.deepEqual(buildShowArgs({ sort: 'date_modified', sort_descending: false }), ['-sort', 'date-modified', '-sort-ascending']);
  assert.throws(() => buildShowArgs({ sort: 'bogus' }), ToolError);
});

test('initialize negotiates a supported protocol version', async () => {
  const unsupported = await handleRequest({ method: 'initialize', params: { protocolVersion: '2099-01-01' } });
  assert.equal(unsupported.protocolVersion, '2025-06-18');
  assert.equal(unsupported.serverInfo.version, SERVER_VERSION);
  const legacy = await handleRequest({ method: 'initialize', params: { protocolVersion: '2025-03-26' } });
  assert.equal(legacy.protocolVersion, '2025-03-26');
  const missing = await handleRequest({ method: 'initialize', params: {} });
  assert.equal(missing.protocolVersion, '2025-06-18');
});

test('server starts stdio mode when launched through a junction path', { skip: process.platform !== 'win32' }, async () => {
  const repo = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const parent = mkdtempSync(join(tmpdir(), 'everything-mcp-link-'));
  const link = join(parent, 'everything-mcp');
  symlinkSync(repo, link, 'junction');
  const child = spawn(process.execPath, [join(link, 'server', 'mcp-server.mjs')], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  });
  try {
    const reply = await new Promise((resolvePromise, reject) => {
      const timer = setTimeout(() => reject(new Error('server did not answer initialize through the junction')), 10000);
      let buffer = '';
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => {
        buffer += chunk;
        if (!buffer.includes('\n')) return;
        clearTimeout(timer);
        try { resolvePromise(JSON.parse(buffer.split('\n')[0])); } catch (error) { reject(error); }
      });
      child.on('error', (error) => { clearTimeout(timer); reject(error); });
      child.on('exit', (code) => { if (code !== null) { clearTimeout(timer); reject(new Error(`server exited early with code ${code}`)); } });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }) + '\n');
    });
    assert.equal(reply.result?.serverInfo?.name, 'everything');
  } finally {
    child.kill();
    rmSync(parent, { recursive: true, force: true });
  }
});

test('parseTsv and tokenizeQuery keep quoted content intact', () => {
  const parsed = parseTsv('Filename\tSize\n"a\tb.txt"\t10\n"say ""hi"".txt"\t20\n');
  assert.deepEqual(parsed.header, ['Filename', 'Size']);
  assert.deepEqual(parsed.rows, [['a\tb.txt', '10'], ['say "hi".txt', '20']]);
  assert.deepEqual(tokenizeQuery('"annual report" ext:pdf'), ['"annual report"', 'ext:pdf']);
  assert.deepEqual(tokenizeQuery('windows  dll'), ['windows', 'dll']);
});

test('run reports timeouts and honours abort signals', async () => {
  const timedOut = await run(process.execPath, ['-e', 'setTimeout(() => {}, 10000)'], { timeoutMs: 100 });
  assert.equal(timedOut.ok, false);
  assert.match(timedOut.failure, /^timed out after 100 ms$/);

  const controller = new AbortController();
  setTimeout(() => controller.abort(), 50);
  const started = Date.now();
  const cancelled = await run(process.execPath, ['-e', 'setTimeout(() => {}, 10000)'], { timeoutMs: 5000, signal: controller.signal });
  assert.equal(cancelled.ok, false);
  assert.equal(cancelled.failure, 'cancelled');
  assert.ok(Date.now() - started < 3000);

  const already = new AbortController();
  already.abort();
  const preCancelled = await run('does-not-exist', [], { signal: already.signal });
  assert.equal(preCancelled.failure, 'cancelled');
});
