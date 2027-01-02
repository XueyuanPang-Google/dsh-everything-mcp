import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUNDLED_ES_PATH,
  locateEverythingExe as sharedLocateEverythingExe,
  pathSearchDirs as sharedPathSearchDirs,
  resolveEsPath,
} from '../lib/everything-paths.mjs';
import { firstLine } from '../lib/text.mjs';
import {
  ToolError,
  SERVER_VERSION,
  buildFilterArgs,
  buildShowArgs,
  assertSafeCommandArgs,
  tokenizeQuery,
  queryTail,
  parseTsv,
  formatSearchOutput,
  formatEmptySearchResult,
  formatTruncatedEmptySearchResult,
  pathSearchDirs,
  locateEverythingExe,
  missingEverythingMessage,
  notRunningEverythingMessage,
  run,
  MAX_CAPTURE_BYTES,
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

test('formatSearchOutput never suggests retrying the same offset when one row exceeds the budget', () => {
  const huge = 'C:\\' + 'x'.repeat(9000) + '.txt';
  const output = formatSearchOutput({ query: 'ext:txt', total: 5, offset: 10, header: ['Filename'], rows: [[huge]] });
  assert.match(output, /^# total=5 returned=0 offset=10$/m);
  assert.match(output, /cannot fit even one complete row/);
  assert.match(output, /use fewer columns, lower max_results, or export/);
  assert.doesNotMatch(output, /continue with offset=10/);
  assert.doesNotMatch(output, /repeat with offset=10/);
  assert.doesNotMatch(output, /x{100}/, 'the oversized row is not cut in half');

  const truncated = formatTruncatedEmptySearchResult('ext:txt', 42, 0);
  assert.match(truncated, /^# total=42 returned=0 offset=0$/m);
  assert.match(truncated, /does not mean the query matched nothing/);
  assert.doesNotMatch(truncated, /no matching items/);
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
    '/uninstall-service', '/install-service', '/admin', '/config', '/debug-log',
    '-uninstallservice', '-installservice', '-startservice', '-deleteusnjournal',
    '-addconfig', '-createfilelist', '-renamelist', '-moveto', '-copyto',
    '-restoresession', '-restoreprevioussession', '-enablerunasadmin',
    '-disableupdatenotification', '-startclientservice', '-stopservice',
  ];
  for (const arg of blocked) {
    assert.throws(() => assertSafeCommandArgs([arg]), ToolError, `expected ${arg} to be refused`);
  }
  assert.doesNotThrow(() => assertSafeCommandArgs(['-reindex', '-exit', '-save-db-now', '-startup', '-folders', 'D:\\data', '-new-window', '-search', 'todo']));
  assert.throws(() => buildShowArgs({ options: ['-uninstall-service'] }), ToolError);
  assert.throws(() => buildShowArgs({ options: ['-new-window -uninstall-service'] }), ToolError);
  assert.throws(() => buildShowArgs({ options: ['-new-window /uninstall-service'] }), ToolError);
  assert.throws(() => buildShowArgs({ query: '/version' }), ToolError);
  assert.throws(() => buildShowArgs({ path: '/tmp' }), ToolError);
  assert.throws(() => buildShowArgs({ filter: '/admin' }), ToolError);
  assert.throws(() => buildShowArgs({ select: '-uninstall-service' }), ToolError);
  assert.throws(() => buildFilterArgs({ path: '/version' }), ToolError);
  assert.throws(() => buildFilterArgs({ parent: '-config' }), ToolError);
  assert.deepEqual(buildShowArgs({ options: ['-new-window', '-zoom 150'] }), ['-new-window', '-zoom', '150']);
});

test('query terms starting with a slash cannot become es.exe switches', () => {
  for (const query of ['/version', '/exit', '/export-csv C:\\temp\\x.csv', 'ext:exe /version', 'foo /reindex bar']) {
    assert.throws(() => queryTail(query, false), (error) => error instanceof ToolError && /starts with '-' or '\/'/.test(error.message), query);
  }
  assert.throws(() => queryTail('/version', true), ToolError);
  assert.deepEqual(queryTail('ext:exe', false), ['ext:exe']);
  assert.deepEqual(queryTail('"C:\\a b\\c.txt"', false), ['"C:\\a b\\c.txt"']);
  assert.deepEqual(queryTail('"/version"', false), ['"/version"'], 'quoted slash terms remain searchable');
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

test('admin, config, file-list, rename and session switches are refused', () => {
  const blocked = [
    '-admin', '-ADMIN', '-index-as-admin', '-svc', '-config', '-config=C:\\everything.ini',
    '-add-config', '-debug-log', '-debug', '-create-file-list', '-create-file-list-no-files',
    '-create-file-list-exclude-files', '-create-file-list-include-only-folders',
    '-rename', '-rename-list', '-move-to', '-move-to-list', '-copy-to', '-copy-to-list',
    '-restore-session', '-restore-previous-session', '-app-data', '-no-app-data',
  ];
  for (const arg of blocked) {
    assert.throws(() => assertSafeCommandArgs([arg]), ToolError, `expected ${arg} to be refused`);
  }
  assert.doesNotThrow(() => assertSafeCommandArgs([
    '-admin-server-share-links', '-reindex', '-exit', '-save-db-now', '-startup', '-search', '-new-window',
  ]));
  assert.throws(() => buildShowArgs({ options: ['-config', 'C:\\everything.ini'] }), ToolError);
  assert.throws(() => buildShowArgs({ options: ['-rename', 'a.txt'] }), ToolError);
  assert.throws(() => buildShowArgs({ options: ['-admin'] }), ToolError);
});

test('show rejects string values that would be parsed as switches', () => {
  for (const [field, value] of [
    ['query', '-exit'], ['path', ' -config C:\\evil.ini'], ['filter', '-rename'], ['select', '-move-to'],
  ]) {
    assert.throws(
      () => buildShowArgs({ [field]: value }),
      (error) => error instanceof ToolError && /must not start with '-'/.test(error.message),
      `expected ${field} to be rejected`,
    );
  }
  assert.deepEqual(
    buildShowArgs({ query: 'report', path: 'C:\\data', filter: 'Everything', select: 'a.txt' }),
    ['-search', 'report', '-path', 'C:\\data', '-filter', 'Everything', '-select', 'a.txt'],
  );
  assert.deepEqual(buildShowArgs({ query: '."-notes"' }), ['-search', '."-notes"']);
});

test('queryTail refuses dash-leading terms unless quoted', () => {
  assert.throws(() => queryTail('-exit', false), ToolError);
  assert.throws(() => queryTail('-name', true), ToolError);
  assert.throws(() => queryTail('report -export-csv C:\\out.csv', false), ToolError);
  assert.deepEqual(queryTail('"-exit" report', false), ['"-exit"', 'report']);
  assert.deepEqual(queryTail('ext:pdf report', false), ['ext:pdf', 'report']);
  assert.deepEqual(queryTail('ext:pdf', true), ['-r', 'ext:pdf']);
});

test('search filter values that would be parsed as switches are refused', () => {
  for (const field of ['path', 'parent']) {
    assert.throws(
      () => buildFilterArgs({ [field]: '-exit' }),
      (error) => error instanceof ToolError && /must not start with '-'/.test(error.message),
      `expected ${field} to be rejected`,
    );
  }
  assert.deepEqual(buildFilterArgs({ path: 'C:\\data', parent: 'C:\\data' }), ['-path', 'C:\\data', '-parent', 'C:\\data']);
});

test('tools/call rejects show values and es queries starting with a dash', async () => {
  const show = await handleRequest({ method: 'tools/call', params: { name: 'show', arguments: { query: '-exit' } } });
  assert.equal(show.isError, true);
  assert.match(show.content[0].text, /must not start with '-'/);
  for (const tool of ['search', 'count', 'export']) {
    const args = tool === 'export' ? { query: '-exit', output_path: join(tmpdir(), 'never-created.csv') } : { query: '-exit' };
    const result = await handleRequest({ method: 'tools/call', params: { name: tool, arguments: args } });
    assert.equal(result.isError, true, `${tool} should reject a dash-leading query`);
    assert.match(result.content[0].text, /starts with '-'/);
  }
});

test('run truncates captured stdout and stderr by byte limit', async () => {
  const head = await run(process.execPath, ['-e', "process.stdout.write('a'.repeat(5000)); process.stderr.write('b'.repeat(5000));"], { maxOutputBytes: 1000 });
  assert.equal(head.ok, true);
  assert.equal(head.truncated, true);
  assert.equal(head.stdoutTruncated, true);
  assert.equal(head.stderrTruncated, true);
  assert.equal(head.stdout.length, 1000);
  assert.equal(head.stderr.length, 1000);
  assert.equal(head.stdout.toString(), 'a'.repeat(1000));
  assert.equal(head.stderr.toString(), 'b'.repeat(1000));

  const tail = await run(process.execPath, ['-e', "process.stdout.write('0123456789'.repeat(500))"], { maxOutputBytes: 1000, keep: 'tail' });
  assert.equal(tail.ok, true);
  assert.equal(tail.truncated, true);
  assert.equal(tail.stdout.length, 1000);
  assert.equal(tail.stdout.toString(), '0123456789'.repeat(100));

  const small = await run(process.execPath, ['-e', "process.stdout.write('ok')"], { maxOutputBytes: 1000 });
  assert.equal(small.truncated, false);
  assert.equal(small.stdout.toString(), 'ok');
  assert.equal(typeof MAX_CAPTURE_BYTES, 'number');
});

test('run settles within the grace period when a descendant keeps stdio open', async () => {
  const script = [
    "const { spawn } = require('node:child_process');",
    "spawn(process.execPath, ['-e', 'setTimeout(() => {}, 8000)'], { stdio: 'inherit' });",
    'setTimeout(() => {}, 8000);',
  ].join(' ');
  const started = Date.now();
  const result = await run(process.execPath, ['-e', script], { timeoutMs: 200 });
  const elapsed = Date.now() - started;
  assert.equal(result.ok, false);
  assert.match(result.failure, /^timed out after 200 ms$/);
  assert.ok(elapsed < 4000, `run took ${elapsed} ms to settle`);
});

test('run kills the whole process tree on cancellation', { skip: process.platform !== 'win32' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'everything-tree-'));
  const pidFile = join(dir, 'grandchild.pid');
  const script = [
    "const { spawn } = require('node:child_process');",
    "const fs = require('node:fs');",
    "const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], { stdio: 'ignore' });",
    `fs.writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));`,
    'setTimeout(() => {}, 30000);',
  ].join(' ');
  const controller = new AbortController();
  const pending = run(process.execPath, ['-e', script], { timeoutMs: 10000, signal: controller.signal });
  try {
    let pid = null;
    for (let i = 0; i < 50 && pid === null; i += 1) {
      await new Promise((done) => setTimeout(done, 100));
      if (existsSync(pidFile)) pid = Number(readFileSync(pidFile, 'utf8').trim()) || null;
    }
    assert.ok(pid, 'grandchild pid was not written');
    controller.abort();
    const result = await pending;
    assert.equal(result.failure, 'cancelled');
    let alive = true;
    for (let i = 0; i < 40 && alive; i += 1) {
      await new Promise((done) => setTimeout(done, 100));
      try { process.kill(pid, 0); } catch { alive = false; }
    }
    assert.equal(alive, false, 'grandchild process is still running');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('locateEverythingExe ignores relative PATH entries', () => {
  // Same drive as the process cwd so the PATH entry is a genuinely relative path.
  const dir = mkdtempSync(join(process.cwd(), '.tmp-everything-path-'));
  try {
    const exe = join(dir, 'Everything.exe');
    writeFileSync(exe, '');
    const relativeDir = relative(process.cwd(), dir);
    assert.ok(relativeDir !== '' && !relativeDir.startsWith('..'));
    assert.equal(locateEverythingExe({ candidates: [], pathEnv: `.;${relativeDir}` }), null);
    assert.equal(locateEverythingExe({ candidates: [], pathEnv: dir }), exe);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('mcp-server re-exports the shared Everything path helpers', () => {
  assert.equal(pathSearchDirs, sharedPathSearchDirs);
  assert.equal(locateEverythingExe, sharedLocateEverythingExe);
  const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
  assert.equal(BUNDLED_ES_PATH, join(repoRoot, 'server', 'bin', 'es.exe'));
  assert.equal(resolveEsPath({ EVERYTHING_ES_PATH: '  D:\\tools\\es.exe  ' }), 'D:\\tools\\es.exe');
  assert.equal(resolveEsPath({ EVERYTHING_ES_PATH: '   ' }), BUNDLED_ES_PATH);
  assert.equal(resolveEsPath({}), BUNDLED_ES_PATH);
});

test('locateEverythingExe honours EVERYTHING_EXE_PATH and the Path variable', () => {
  const dir = mkdtempSync(join(process.cwd(), '.tmp-mcp-exe-'));
  try {
    const exe = join(dir, 'Everything.exe');
    writeFileSync(exe, '');
    assert.equal(locateEverythingExe({ env: { EVERYTHING_EXE_PATH: `  ${exe}  ` }, pathEnv: '' }), exe);
    assert.equal(locateEverythingExe({ candidates: [], env: { Path: dir } }), exe);
    assert.equal(locateEverythingExe({ candidates: ['', '   '], pathEnv: '' }), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('shared firstLine feeds the status version lines', () => {
  assert.equal(firstLine('1.1.0.27\r\nsecond'), '1.1.0.27');
  assert.equal(firstLine('\r\n'), null);
});
