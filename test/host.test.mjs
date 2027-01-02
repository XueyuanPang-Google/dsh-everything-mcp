import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUNDLED_ES_PATH,
  exeCandidates,
  locateEverythingExe,
  pathSearchDirs as sharedPathSearchDirs,
  resolveEsPath,
} from '../lib/everything-paths.mjs';
import { systemTool, terminateProcessTree } from '../lib/system-tool.mjs';
import { cleanOutput as sharedCleanOutput, firstLine } from '../lib/text.mjs';
import {
  cleanOutput,
  expandEnvVariables,
  evaluateDownloadResult,
  evaluateInstallResult,
  findWinget,
  getStatus,
  installEverything,
  downloadEverything,
  isUnsupportedWingetFlagOutput,
  isLocalRequest,
  locateExe,
  parseRegQueryValue,
  pathSearchDirs,
  resetHostCaches,
  resolveDownloadDir,
  runWingetCompat,
} from '../index.js';

const WHERE_EXE = 'C:\\Windows\\System32\\where.exe';
const REG_EXE = 'C:\\Windows\\System32\\reg.exe';
const GUID = '{374DE290-123F-4565-9164-39C4925E467B}';
const runFailure = (stderr = '', code = 1) => ({ ok: false, code, stdout: '', stderr, failure: undefined });
const runSuccess = (stdout = '') => ({ ok: true, code: 0, stdout, stderr: '', failure: undefined });

test('locateExe ignores relative and empty PATH entries', () => {
  const dir = mkdtempSync(join(process.cwd(), '.tmp-host-path-'));
  try {
    const exe = join(dir, 'Everything.exe');
    writeFileSync(exe, '');
    const relativeDir = relative(process.cwd(), dir);
    assert.ok(relativeDir !== '' && !relativeDir.startsWith('..'));
    assert.deepEqual(pathSearchDirs(`.;;"";${relativeDir};${dir}`), [dir]);
    assert.equal(locateExe({ candidates: [], pathEnv: `.;${relativeDir}` }), null);
    assert.equal(locateExe({ candidates: [], pathEnv: dir }), exe);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('findWinget caches its probe and never builds relative executable paths', async () => {
  resetHostCaches();
  const env = { SystemRoot: 'C:\\Windows', LOCALAPPDATA: '' };
  const calls = [];
  const seen = [];
  const run = async (program, args) => { calls.push([program, ...args]); return runFailure('not found'); };
  const exists = (candidate) => { seen.push(candidate); return candidate === WHERE_EXE; };
  assert.equal(await findWinget({ env, run, exists, now: () => 1000 }), null);
  assert.deepEqual(calls, [[WHERE_EXE, 'winget']]);
  assert.ok(seen.every((candidate) => candidate.startsWith('C:\\Windows')));
  // Second lookup inside the TTL reuses the cached value without spawning anything.
  const afterCache = await findWinget({ env, run: async () => { throw new Error('should not run'); }, exists, now: () => 1001 });
  assert.equal(afterCache, null);
  assert.equal(calls.length, 1);

  resetHostCaches();
  const relativeSeen = [];
  const relativeResult = await findWinget({
    env: { SystemRoot: 'C:\\Windows', LOCALAPPDATA: 'relative\\AppData' },
    run: async () => runFailure('not found'),
    exists: (candidate) => { relativeSeen.push(candidate); return candidate === WHERE_EXE; },
    now: () => 2000,
  });
  assert.equal(relativeResult, null);
  assert.ok(relativeSeen.every((candidate) => candidate.startsWith('C:\\Windows')), 'relative LOCALAPPDATA must not be joined');

  resetHostCaches();
  const alias = 'C:\\Users\\me\\AppData\\Local\\Microsoft\\WindowsApps\\winget.exe';
  const aliasResult = await findWinget({
    env: { SystemRoot: 'C:\\Windows', LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local' },
    run: async () => runFailure('not found'),
    exists: (candidate) => candidate === WHERE_EXE || candidate === alias,
    now: () => 3000,
  });
  assert.equal(aliasResult, alias);

  resetHostCaches();
  const found = 'C:\\Users\\me\\AppData\\Local\\Microsoft\\WindowsApps\\winget.exe';
  const whereResult = await findWinget({
    env: { SystemRoot: 'C:\\Windows', LOCALAPPDATA: '' },
    run: async (program, args) => { assert.equal(program, WHERE_EXE); assert.deepEqual(args, ['winget']); return runSuccess(`${found}\r\n`); },
    exists: (candidate) => candidate === WHERE_EXE || candidate === found,
    now: () => 4000,
  });
  assert.equal(whereResult, found);

  resetHostCaches();
  const relativeWhere = await findWinget({
    env: { SystemRoot: 'C:\\Windows', LOCALAPPDATA: '' },
    run: async () => runSuccess('winget.exe\r\n'),
    exists: (candidate) => candidate === WHERE_EXE,
    now: () => 5000,
  });
  assert.equal(relativeWhere, null, 'a relative where.exe result must be ignored');
  resetHostCaches();
});

test('expandEnvVariables and parseRegQueryValue read the known-folder registry value', () => {
  assert.equal(expandEnvVariables('%userprofile%\\Downloads', { USERPROFILE: 'C:\\Users\\Alice' }), 'C:\\Users\\Alice\\Downloads');
  assert.equal(expandEnvVariables('%MISSING%\\Downloads', {}), '%MISSING%\\Downloads');
  const output = [
    'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders',
    `    ${GUID}    REG_EXPAND_SZ    %USERPROFILE%\\Downloads`,
    '    {OTHER}    REG_SZ    C:\\Elsewhere',
  ].join('\r\n');
  assert.equal(parseRegQueryValue(output, GUID), '%USERPROFILE%\\Downloads');
  assert.equal(parseRegQueryValue(output, '{MISSING}'), null);
});

test('resolveDownloadDir honours OneDrive redirection and falls back to homedir Downloads', async () => {
  resetHostCaches();
  const oneDrive = 'C:\\Users\\Alice\\OneDrive\\Downloads';
  const env = { SystemRoot: 'C:\\Windows', USERPROFILE: 'C:\\Users\\Alice' };
  const runReg = (value) => async (program, args) => {
    assert.equal(program, REG_EXE);
    assert.ok(args.includes(GUID));
    return runSuccess(`HKEY_CURRENT_USER\\...\\User Shell Folders\r\n    ${GUID}    REG_EXPAND_SZ    ${value}\r\n`);
  };
  const existsReg = (candidate) => candidate === REG_EXE;
  const dir = await resolveDownloadDir({
    platform: 'win32', env, exists: existsReg, run: runReg(oneDrive), homedir: 'C:\\Users\\Alice', fresh: true,
  });
  assert.equal(dir, 'C:\\Users\\Alice\\OneDrive\\Downloads\\Everything');

  const expanded = await resolveDownloadDir({
    platform: 'win32', env, exists: existsReg, run: runReg('%USERPROFILE%\\Downloads'), homedir: 'C:\\Users\\Alice', fresh: true,
  });
  assert.equal(expanded, 'C:\\Users\\Alice\\Downloads\\Everything');

  const fallback = await resolveDownloadDir({
    platform: 'win32', env, exists: existsReg, run: async () => runFailure('registry unavailable'), homedir: 'C:\\Users\\Alice', fresh: true,
  });
  assert.equal(fallback, 'C:\\Users\\Alice\\Downloads\\Everything');

  const unresolved = await resolveDownloadDir({
    platform: 'win32', env: { SystemRoot: 'C:\\Windows' }, exists: existsReg, run: runReg('%MISSING%\\Downloads'), homedir: 'C:\\Users\\Alice', fresh: true,
  });
  assert.equal(unresolved, 'C:\\Users\\Alice\\Downloads\\Everything');

  // Non-ASCII profile paths come back garbled from reg.exe's OEM output; read them via PowerShell UTF-8 instead.
  const psExe = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  let psScript = '';
  const powershell = await resolveDownloadDir({
    platform: 'win32',
    env: { SystemRoot: 'C:\\Windows' },
    exists: (candidate) => candidate === REG_EXE || candidate === psExe,
    run: async (program, args) => {
      if (program === REG_EXE) return runSuccess(`    ${GUID}    REG_EXPAND_SZ    C:\\Users\\\uFFFD\\Downloads\r\n`);
      assert.equal(program, psExe);
      assert.ok(args.includes('-NoProfile'));
      psScript = args[args.indexOf('-Command') + 1];
      return runSuccess('C:\\Users\\张三\\OneDrive\\Downloads\r\n');
    },
    homedir: 'C:\\Users\\Alice',
    fresh: true,
  });
  assert.equal(powershell, 'C:\\Users\\张三\\OneDrive\\Downloads\\Everything');
  assert.ok(psScript.includes("[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders')"), 'uses the valid CurrentUser registry API');
  assert.ok(psScript.includes(".GetValue('{374DE290-123F-4565-9164-39C4925E467B}')"), 'reads the Downloads known-folder GUID');
  assert.equal(psScript.includes('::GetValue('), false, 'no invalid two-argument static GetValue overload');
  resetHostCaches();
});

test('getStatus caches probes for its TTL and shares one in-flight probe', async () => {
  resetHostCaches();
  let clock = 1000;
  const calls = { version: 0, current: 0, winget: 0, locate: 0, dir: 0 };
  const run = async (program, args) => {
    if (args[0] === '-version') { calls.version += 1; return runSuccess('1.1.0.27\r\n'); }
    if (args[0] === '-get-everything-version') {
      calls.current += 1;
      await new Promise((done) => setTimeout(done, 15));
      return runSuccess('1.4.1.1028\r\n');
    }
    throw new Error(`unexpected es.exe args: ${args.join(' ')}`);
  };
  const deps = {
    platform: 'win32',
    env: {},
    now: () => clock,
    run,
    exists: () => true,
    resolveEsPath: () => 'C:\\fake\\es.exe',
    locateExe: () => { calls.locate += 1; return 'C:\\Program Files\\Everything\\Everything.exe'; },
    findWinget: async () => { calls.winget += 1; return 'C:\\winget.exe'; },
    resolveDownloadDir: async () => { calls.dir += 1; return 'C:\\Users\\me\\Downloads\\Everything'; },
  };
  const [a, b, c] = await Promise.all([getStatus(deps), getStatus(deps), getStatus(deps)]);
  for (const status of [a, b, c]) {
    assert.equal(status.running, true);
    assert.equal(status.installed, true);
    assert.equal(status.esVersion, '1.1.0.27');
    assert.equal(status.everythingVersion, '1.4.1.1028');
    assert.equal(status.wingetPath, 'C:\\winget.exe');
    assert.equal(status.downloadDir, 'C:\\Users\\me\\Downloads\\Everything');
    assert.equal(status.busy, null);
  }
  assert.deepEqual(calls, { version: 1, current: 1, winget: 1, locate: 1, dir: 1 });

  clock = 2000;
  await getStatus(deps);
  assert.deepEqual(calls, { version: 1, current: 1, winget: 1, locate: 1, dir: 1 }, 'within the TTL nothing is probed again');

  clock = 1000 + 2500;
  await getStatus(deps);
  assert.deepEqual(calls, { version: 2, current: 2, winget: 2, locate: 2, dir: 2 }, 'after the TTL the status is refreshed');
  resetHostCaches();
});

test('runWingetCompat degrades past unsupported --silent and --disable-interactivity flags', async () => {
  const base = ['install', '--id', 'voidtools.Everything'];
  const flags = ['--silent', '--disable-interactivity'];
  const run = (script) => async (program, args) => { assert.equal(program, 'C:\\winget.exe'); return script.shift()(args); };

  const oneDrop = [];
  const first = await runWingetCompat(run([
    (args) => { oneDrop.push(args); return runFailure('Unrecognized command: --disable-interactivity'); },
    (args) => { oneDrop.push(args); return runSuccess('done'); },
  ]), 'C:\\winget.exe', base, flags, { timeoutMs: 1 });
  assert.equal(first.ok, true);
  assert.equal(first.attempts.length, 2);
  assert.deepEqual(oneDrop[0].slice(-2), ['--silent', '--disable-interactivity']);
  assert.deepEqual(oneDrop[1].slice(-1), ['--silent']);
  assert.deepEqual(first.omittedFlags, ['--disable-interactivity']);
  assert.equal(first.degraded, true);

  const twoDrops = [];
  const second = await runWingetCompat(run([
    (args) => { twoDrops.push(args); return runFailure('Invalid argument: --disable-interactivity'); },
    (args) => { twoDrops.push(args); return runFailure('Invalid argument: --silent'); },
    (args) => { twoDrops.push(args); return runSuccess('done'); },
  ]), 'C:\\winget.exe', base, flags, { timeoutMs: 1 });
  assert.equal(second.ok, true);
  assert.equal(second.attempts.length, 3);
  assert.deepEqual(twoDrops[2], base);
  assert.deepEqual(second.omittedFlags, flags);

  const genericCalls = [];
  const generic = await runWingetCompat(run([
    (args) => { genericCalls.push(args); return runFailure('The installer failed with exit code 1603'); },
  ]), 'C:\\winget.exe', base, flags, { timeoutMs: 1 });
  assert.equal(generic.ok, false);
  assert.equal(genericCalls.length, 1);
  assert.deepEqual(generic.omittedFlags, []);

  const plain = await runWingetCompat(run([() => runSuccess('ok')]), 'C:\\winget.exe', base, flags, { timeoutMs: 1 });
  assert.equal(plain.attempts.length, 1);
  assert.deepEqual(plain.omittedFlags, []);
  assert.equal(isUnsupportedWingetFlagOutput('Unrecognized command: --disable-interactivity'), true);
  assert.equal(isUnsupportedWingetFlagOutput('无法识别的参数: --silent'), true);
  assert.equal(isUnsupportedWingetFlagOutput('Something broke'), false);
});

test('installEverything reports ok only when winget succeeds and Everything is verified', async () => {
  let installed = false;
  const statusCalls = [];
  const status = async (options = {}) => {
    statusCalls.push(options.fresh === true);
    return {
      platform: 'win32',
      installed,
      running: installed,
      exePath: installed ? 'C:\\Program Files\\Everything\\Everything.exe' : null,
      wingetPath: 'C:\\winget.exe',
    };
  };

  const attempts = [];
  const runRetry = async (program, args) => {
    attempts.push(args);
    if (args.includes('--disable-interactivity')) return runFailure('Unrecognized command: --disable-interactivity');
    installed = true;
    return runSuccess('Successfully installed');
  };
  const installedResult = await installEverything({ platform: 'win32', status, run: runRetry });
  assert.equal(installedResult.ok, true);
  assert.equal(installedResult.exitCode, 0);
  assert.equal(attempts.length, 2);
  assert.deepEqual(installedResult.omittedFlags, ['--disable-interactivity']);
  assert.deepEqual(statusCalls, [true, true]);

  installed = false;
  const generic = await installEverything({ platform: 'win32', status, run: async () => runFailure('failed to install', 1) });
  assert.equal(generic.ok, false);
  assert.equal(generic.code, 'winget-failed');
  assert.match(generic.message, /winget install failed/);

  installed = false;
  const unverified = await installEverything({ platform: 'win32', status, run: async () => runSuccess('Successfully installed') });
  assert.equal(unverified.ok, false, 'winget exit 0 without an installed Everything is not success');
  assert.equal(unverified.code, 'verify-failed');

  const unverifiedAfter = evaluateInstallResult({ outcome: { ok: false, code: 1 }, after: { installed: true } });
  assert.equal(unverifiedAfter.ok, false, 'non-zero winget exit is not success even if Everything appears installed');
  assert.equal(evaluateInstallResult({ outcome: { ok: true }, after: { installed: true } }).ok, true);
  assert.equal(evaluateDownloadResult({ outcome: { ok: true }, newFiles: [] }).ok, false);
  assert.equal(evaluateDownloadResult({ outcome: { ok: false }, newFiles: [{ name: 'x.exe' }] }).ok, false);
  assert.equal(evaluateDownloadResult({ outcome: { ok: true }, newFiles: [{ name: 'x.exe' }] }).ok, true);
  const already = evaluateDownloadResult({ outcome: { ok: true }, newFiles: [], existingInstallers: [{ name: 'Everything-Setup.exe' }] });
  assert.equal(already.ok, true);
  assert.equal(already.alreadyDownloaded, true);
  assert.match(already.message, /already in the download folder/);
});

test('downloadEverything requires fresh installer files and retries old winget flags', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'everything-download-'));
  const dirEmpty = mkdtempSync(join(tmpdir(), 'everything-download-empty-'));
  try {
    const status = async () => ({ platform: 'win32', installed: false, wingetPath: 'C:\\winget.exe' });
    const attempts = [];
    const runRetry = async (program, args) => {
      attempts.push(args);
      if (args.includes('--disable-interactivity')) return runFailure('Invalid argument: --disable-interactivity');
      const target = args[args.indexOf('--download-directory') + 1];
      writeFileSync(join(target, 'Everything-Setup.exe'), 'installer-bytes');
      return runSuccess('Downloaded');
    };
    const downloaded = await downloadEverything({ platform: 'win32', status, run: runRetry, downloadDir: dir });
    assert.equal(downloaded.ok, true);
    assert.equal(attempts.length, 2);
    assert.deepEqual(downloaded.omittedFlags, ['--disable-interactivity']);
    assert.equal(downloaded.downloadDir, dir);
    assert.deepEqual(downloaded.files.map((file) => file.name), ['Everything-Setup.exe']);

    // Pre-existing files alone must not turn a no-op winget run into success.
    writeFileSync(join(dirEmpty, 'old-installer.exe'), 'old');
    const empty = await downloadEverything({ platform: 'win32', status, run: async () => runSuccess('Nothing downloaded'), downloadDir: dirEmpty });
    assert.equal(empty.ok, false);
    assert.equal(empty.code, 'download-empty');
    assert.deepEqual(empty.files.map((file) => file.name), ['old-installer.exe']);

    const failed = await downloadEverything({ platform: 'win32', status, run: async () => runFailure('network error', 1), downloadDir: dirEmpty });
    assert.equal(failed.ok, false);
    assert.equal(failed.code, 'winget-failed');

    // Re-downloading the same version may leave an identical installer untouched; that is still success.
    const dirRepeat = mkdtempSync(join(tmpdir(), 'everything-download-repeat-'));
    try {
      writeFileSync(join(dirRepeat, 'Everything-Setup.exe'), 'installer-bytes');
      const repeat = await downloadEverything({ platform: 'win32', status, run: async () => runSuccess('Downloaded'), downloadDir: dirRepeat });
      assert.equal(repeat.ok, true);
      assert.equal(repeat.alreadyDownloaded, true);
      assert.match(repeat.message, /already in the download folder/);
      assert.deepEqual(repeat.files.map((file) => file.name), ['Everything-Setup.exe']);
    } finally {
      rmSync(dirRepeat, { recursive: true, force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(dirEmpty, { recursive: true, force: true });
  }
});

test('cleanOutput keeps its existing contract', () => {
  assert.equal(cleanOutput('\u001b[32mFound\u001b[0m\r\n\r\nInstalled  '), 'Found\nInstalled');
});

test('host re-exports the shared Everything path and output helpers', () => {
  assert.equal(pathSearchDirs, sharedPathSearchDirs);
  assert.equal(cleanOutput, sharedCleanOutput);
  const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
  assert.equal(BUNDLED_ES_PATH, join(repoRoot, 'server', 'bin', 'es.exe'));
  assert.equal(resolveEsPath({ EVERYTHING_ES_PATH: '  D:\\tools\\es.exe  ' }), 'D:\\tools\\es.exe');
  assert.equal(resolveEsPath({ EVERYTHING_ES_PATH: '   ' }), BUNDLED_ES_PATH);
  assert.equal(resolveEsPath({}), BUNDLED_ES_PATH);
});

test('shared EXE candidates trim overrides and skip blank entries', () => {
  assert.deepEqual(exeCandidates({}), [
    'C:\\Program Files\\Everything\\Everything.exe',
    'C:\\Program Files (x86)\\Everything\\Everything.exe',
  ]);
  assert.deepEqual(exeCandidates({ EVERYTHING_EXE_PATH: '  D:\\Portable\\Everything.exe  ' }), [
    'D:\\Portable\\Everything.exe',
    'C:\\Program Files\\Everything\\Everything.exe',
    'C:\\Program Files (x86)\\Everything\\Everything.exe',
  ]);
  const dir = mkdtempSync(join(process.cwd(), '.tmp-host-shared-'));
  try {
    const exe = join(dir, 'Everything.exe');
    writeFileSync(exe, '');
    assert.equal(locateExe({ candidates: [], pathEnv: `"${dir}"` }), exe);
    assert.equal(locateExe({ candidates: [exe] }), exe);
    assert.equal(locateExe({ candidates: [''], pathEnv: '' }), null);
    assert.equal(locateEverythingExe({ candidates: [], pathEnv: dir }), exe);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('shared system tools only resolve absolute SystemRoot paths', () => {
  const where = 'C:\\Windows\\System32\\where.exe';
  assert.equal(systemTool('where.exe', { SystemRoot: 'C:\\Windows' }, (candidate) => candidate === where), where);
  assert.equal(systemTool('where.exe', { SystemRoot: '  C:\\Windows  ' }, (candidate) => candidate === where), where);
  assert.equal(systemTool('where.exe', { SystemRoot: 'C:\\Windows' }, () => false), null);
  assert.equal(systemTool('where.exe', { SystemRoot: 'relative\\Windows' }, () => true), null);
  assert.equal(systemTool('where.exe', {}, () => true), null);
  let killed = false;
  terminateProcessTree(null);
  terminateProcessTree({ pid: 0, kill() { killed = true; } });
  assert.equal(killed, false);
});

test('shared firstLine trims and keeps only the first line', () => {
  assert.equal(firstLine('\n  \r\nfirst\r\nsecond'), 'first');
  assert.equal(firstLine('single  '), 'single');
  assert.equal(firstLine('   '), null);
  assert.equal(firstLine(undefined), null);
  assert.equal(firstLine(null), null);
});

test('local-only guard requires loopback socket, loopback Host and no forwarding headers', () => {
  const local = (headers, remoteAddress) => isLocalRequest({ headers, socket: { remoteAddress } });
  assert.equal(local({ host: '127.0.0.1:51921' }, '127.0.0.1'), true);
  assert.equal(local({ host: 'localhost:51921' }, '::1'), true);
  assert.equal(local({ host: '127.0.0.1:51921' }, '::ffff:127.0.0.1'), true);
  assert.equal(local({ host: '127.0.0.1:51921' }, '192.168.1.8'), false, 'forged loopback Host from a remote peer');
  assert.equal(local({ host: 'example.com' }, '127.0.0.1'), false, 'loopback peer with non-loopback Host');
  assert.equal(local({ host: '127.0.0.1:51921', 'x-forwarded-for': '203.0.113.9' }, '127.0.0.1'), false);
  assert.equal(local({ host: '127.0.0.1:51921', forwarded: 'for=127.0.0.1' }, '127.0.0.1'), false);
  assert.equal(local({ host: '127.0.0.1:51921', 'x-real-ip': '203.0.113.9' }, '127.0.0.1'), false);
  assert.equal(isLocalRequest({ headers: { host: '127.0.0.1:51921' } }), true, 'in-process request without a socket');
});
