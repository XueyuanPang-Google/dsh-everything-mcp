import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { deflateRawSync } from 'node:zlib';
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
import { extractZipEntry } from '../lib/zip.mjs';
import {
  ES_LATEST_URL as SOURCE_ES_LATEST_URL,
  ES_RELEASE_PAGE_URL,
  PLUGIN_RELEASES_URL,
  getLatestEsRelease,
  normalizeGhProxies,
  parseEverythingDownloads,
  proxyUrl,
  sha256Hex,
} from '../lib/update-sources.mjs';
import {
  PLUGIN_VERSION,
  cancelActiveUpdate,
  checkUpdates,
  compareVersions,
  getUpdateProgress,
  cleanOutput,
  esPathInfo,
  expandEnvVariables,
  managedEsPath,
  readFileVersion,
  resetEs,
  resetUpdateCaches,
  updateEs,
  updateEverything,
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

function makeZip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const raw = Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data);
    const method = file.method ?? 8;
    const compressed = method === 8 ? deflateRawSync(raw) : raw;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    const localRecord = Buffer.concat([local, name, compressed]);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    const centralRecord = Buffer.concat([central, name]);
    locals.push(localRecord);
    centrals.push(centralRecord);
    offset += localRecord.length;
  }
  const centralDirectory = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDirectory.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralDirectory, eocd]);
}

function jsonReply(body) {
  return {
    ok: true, status: 200,
    headers: { get: () => null },
    async arrayBuffer() { return Buffer.from(JSON.stringify(body)); },
    async text() { return JSON.stringify(body); },
    async json() { return body; },
  };
}

function bufferReply(body) {
  const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body);
  return {
    ok: true, status: 200,
    headers: { get: (name) => (String(name).toLowerCase() === 'content-length' ? String(buffer.length) : null) },
    async arrayBuffer() { return buffer; },
    async text() { return buffer.toString('utf8'); },
    async json() { return JSON.parse(buffer.toString('utf8')); },
  };
}

function mockFetch(routes) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const route = routes[url];
    if (!route) throw new Error('Unexpected fetch URL: ' + url);
    const value = typeof route === 'function' ? await route(url, init) : route;
    if (value instanceof Error) throw value;
    return value;
  };
  return { fetchImpl, calls };
}

const ES_RELEASE_URL = 'https://api.github.com/repos/voidtools/ES/releases/latest';
const DOWNLOADS_URL = 'https://www.voidtools.com/downloads/';
const SAMPLE_HTML = [
  '<a href="/Everything-1.4.1.1032.x64-Setup.exe">stable</a>',
  '<a href="/Everything-1.4.1.1032.x64.en-US-Setup.exe">en</a>',
  '<a href="/Everything-1.4.1.1032.x64.zip">zip</a>',
  '<a href="/Everything-1.5.0.1427b.x64-Setup.exe">beta</a>',
  '<a href="/Everything-1.5.0.1427b.x86-Setup.exe">beta x86</a>',
].join('');

test('compareVersions orders numeric parts and alpha/beta suffixes', () => {
  assert.ok(compareVersions('1.1.0.27', '1.1.1.40') < 0);
  assert.ok(compareVersions('1.4.1.1032', '1.5.0.1427b') < 0);
  assert.ok(compareVersions('1.5.0.1423b', '1.5.0.1427b') < 0);
  assert.ok(compareVersions('1.5.0.1427b', '1.5.0.1427a') > 0);
  assert.ok(compareVersions('1.5.0.1427', '1.5.0.1427b') > 0);
  assert.equal(compareVersions('1.4.1.1032', '1.4.1.1032'), 0);
});

test('extractZipEntry reads deflated and stored entries and rejects corrupt archives', () => {
  const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(2048, 7)]);
  const deflated = makeZip([{ name: 'es.exe', data: exe, method: 8 }]);
  assert.deepEqual(extractZipEntry(deflated, 'es.exe'), exe);
  const stored = makeZip([{ name: 'nested/es.exe', data: exe, method: 0 }]);
  assert.deepEqual(extractZipEntry(stored, 'es.exe'), exe);
  assert.throws(() => extractZipEntry(Buffer.from('not a zip'), 'es.exe'), /ZIP/);
  assert.throws(() => extractZipEntry(deflated, 'missing.exe'), /not found/);
});

test('Everything download parser prefers multilingual installers and picks stable/beta', () => {
  const html = [
    '<a href="/Everything-1.4.1.1032.x64.en-US-Setup.exe">en</a>',
    '<a href="/Everything-1.4.1.1032.x64-Setup.exe">multi</a>',
    '<a href="/Everything-1.5.0.1427b.x64.en-US-Setup.exe">beta en</a>',
    '<a href="/Everything-1.5.0.1427b.x64-Setup.exe">beta multi</a>',
  ].join('');
  const catalog = parseEverythingDownloads(html, 'x64');
  assert.equal(catalog.stable.version, '1.4.1.1032');
  assert.equal(catalog.stable.fileName, 'Everything-1.4.1.1032.x64-Setup.exe');
  assert.equal(catalog.beta.version, '1.5.0.1427b');
  assert.equal(catalog.beta.fileName, 'Everything-1.5.0.1427b.x64-Setup.exe');
  assert.equal(parseEverythingDownloads(html, 'arm64').stable, null, 'no ARM64 installer in this sample');
});

test('managed es.exe path is preferred over the bundled copy but env override wins', () => {
  const dir = mkdtempSync(join(tmpdir(), 'everything-managed-es-'));
  try {
    const env = { LOCALAPPDATA: dir };
    const managed = join(dir, 'dsh-everything-mcp', 'bin', 'es.exe');
    assert.equal(managedEsPath(env), managed);
    assert.deepEqual(esPathInfo(env, { exists: () => false }), { path: BUNDLED_ES_PATH, source: 'bundled' });
    mkdirSync(join(dir, 'dsh-everything-mcp', 'bin'), { recursive: true });
    writeFileSync(managed, 'stub', { flag: 'w' });
    assert.deepEqual(esPathInfo(env), { path: managed, source: 'managed' });
    assert.deepEqual(esPathInfo({ ...env, EVERYTHING_ES_PATH: 'D:\\tools\\es.exe' }), { path: 'D:\\tools\\es.exe', source: 'env' });
    assert.deepEqual(esPathInfo({}), { path: BUNDLED_ES_PATH, source: 'bundled' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('checkUpdates reports latest official es.exe and stable/beta Everything releases', async () => {
  resetHostCaches();
  const esZip = makeZip([{ name: 'es.exe', data: Buffer.concat([Buffer.from('MZ'), Buffer.alloc(2048, 1)]) }]);
  const stableHash = 'a'.repeat(64);
  const betaHash = 'b'.repeat(64);
  const { fetchImpl, calls } = mockFetch({
    [ES_RELEASE_URL]: jsonReply({ tag_name: '1.1.1.40', assets: [{ name: 'ES-1.1.1.40.x64.zip', size: esZip.length, url: 'https://api.github.com/repos/voidtools/ES/releases/assets/1', browser_download_url: 'https://github.com/voidtools/ES/releases/download/1.1.1.40/ES-1.1.1.40.x64.zip', digest: 'sha256:' + sha256Hex(esZip) }] }),
    [PLUGIN_RELEASES_URL]: jsonReply({ tag_name: 'v9.9.9', html_url: 'https://github.com/XueyuanPang-Google/dsh-everything-mcp/releases/tag/v9.9.9' }),
    [DOWNLOADS_URL]: bufferReply(SAMPLE_HTML),
    'https://www.voidtools.com/Everything-1.4.1.1032.sha256': bufferReply(`${stableHash} *Everything-1.4.1.1032.x64-Setup.exe\n`),
    'https://www.voidtools.com/Everything-1.5.0.1427b.sha256': bufferReply(`${betaHash} *Everything-1.5.0.1427b.x64-Setup.exe\n`),
  });
  const status = { platform: 'win32', installed: true, esVersion: '1.1.0.27', esSource: 'bundled', everythingVersion: null, exePath: 'C:\\Program Files\\Everything\\Everything.exe' };
  const run = async () => runSuccess('1.5.0.1427b\r\n');
  const result = await checkUpdates({ fetchImpl, status: async () => status, run, arch: 'x64', env: { SystemRoot: 'C:\\Windows' }, exists: () => true });
  assert.equal(result.ok, true);
  assert.equal(result.es.latestVersion, '1.1.1.40');
  assert.equal(result.es.updateAvailable, true);
  assert.equal(result.es.source, 'bundled');
  assert.equal(result.everything.currentVersion, '1.5.0.1427b');
  assert.equal(result.everything.stable.version, '1.4.1.1032');
  assert.equal(result.everything.stable.sha256, stableHash);
  assert.equal(result.everything.stable.updateAvailable, false);
  assert.equal(result.everything.beta.version, '1.5.0.1427b');
  assert.equal(result.everything.beta.sha256, betaHash);
  assert.equal(result.everything.beta.updateAvailable, false);
  assert.equal(result.everything.beta.fileName, 'Everything-1.5.0.1427b.x64-Setup.exe');
  assert.equal(result.everything.stable.currentNewer, true);
  assert.equal(result.everything.beta.currentNewer, false);
  assert.equal(result.plugin.currentVersion, PLUGIN_VERSION);
  assert.equal(result.plugin.latestVersion, '9.9.9');
  assert.equal(result.plugin.updateAvailable, true);
  assert.equal(result.plugin.releaseUrl, 'https://github.com/XueyuanPang-Google/dsh-everything-mcp/releases/tag/v9.9.9');
  assert.equal(result.plugin.error, null);
  assert.deepEqual(result.errors, []);
  const firstCount = calls.length;
  const cached = await checkUpdates({ fetchImpl, status: async () => status, run, arch: 'x64', env: { SystemRoot: 'C:\\Windows' }, exists: () => true });
  assert.equal(calls.length, firstCount, 'release metadata is cached');
  assert.equal(cached.es.latestVersion, '1.1.1.40');
  resetHostCaches();
});

test('checkUpdates keeps partial results when one official source fails', async () => {
  resetHostCaches();
  const { fetchImpl } = mockFetch({
    [ES_RELEASE_URL]: new Error('GitHub unreachable'),
    [PLUGIN_RELEASES_URL]: jsonReply({ tag_name: 'v' + PLUGIN_VERSION }),
    [DOWNLOADS_URL]: bufferReply(SAMPLE_HTML),
    'https://www.voidtools.com/Everything-1.4.1.1032.sha256': bufferReply(''),
    'https://www.voidtools.com/Everything-1.5.0.1427b.sha256': bufferReply(''),
  });
  const status = { platform: 'win32', installed: true, esVersion: '1.1.0.27', esSource: 'bundled', everythingVersion: '1.4.1.1030', exePath: 'C:\\Program Files\\Everything\\Everything.exe' };
  const result = await checkUpdates({ fetchImpl, status: async () => status, arch: 'x64', run: async () => runSuccess('1.4.1.1030') });
  assert.equal(result.ok, true);
  assert.equal(result.es.latestVersion, null);
  assert.match(result.es.error, /GitHub unreachable/);
  assert.equal(result.everything.stable.version, '1.4.1.1032');
  assert.equal(result.everything.stable.updateAvailable, true);
  assert.equal(result.errors.length, 1);
  resetHostCaches();
});

test('updateEs downloads, verifies and installs a managed es.exe and resetEs restores bundled', async () => {
  resetHostCaches();
  const dir = mkdtempSync(join(tmpdir(), 'everything-update-es-'));
  const managed = join(dir, 'bin', 'es.exe');
  const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(2048, 3)]);
  const zip = makeZip([{ name: 'es.exe', data: exe }]);
  const assetUrl = 'https://api.github.com/repos/voidtools/ES/releases/assets/1';
  const { fetchImpl } = mockFetch({
    [ES_RELEASE_URL]: jsonReply({ tag_name: '1.1.1.40', assets: [{ name: 'ES-1.1.1.40.x64.zip', size: zip.length, url: assetUrl, browser_download_url: 'https://github.com/voidtools/ES/releases/download/1.1.1.40/ES-1.1.1.40.x64.zip', digest: 'sha256:' + sha256Hex(zip) }] }),
    [assetUrl]: bufferReply(zip),
  });
  const status = async () => ({
    platform: 'win32', installed: true,
    esVersion: existsSync(managed) ? '1.1.1.40' : '1.1.0.27',
    esSource: existsSync(managed) ? 'managed' : 'bundled',
    esPath: existsSync(managed) ? managed : BUNDLED_ES_PATH,
    managedEsPath: managed,
  });
  const run = async (program, args) => {
    if (args[0] === '-version') { assert.ok(program.includes('.tmp-')); return runSuccess('1.1.1.40\r\n'); }
    throw new Error('unexpected run: ' + program + ' ' + args.join(' '));
  };
  try {
    const updated = await updateEs({ fetchImpl, status, run, arch: 'x64', managedPath: managed, env: { LOCALAPPDATA: dir } });
    assert.equal(updated.ok, true);
    assert.equal(updated.version, '1.1.1.40');
    assert.equal(updated.path, managed);
    assert.equal(updated.status.esSource, 'managed');
    assert.deepEqual(readFileSync(managed), exe);
    assert.deepEqual(readdirSync(join(dir, 'bin')), ['es.exe'], 'temporary files are cleaned up');
    const again = await updateEs({ fetchImpl, status, run, arch: 'x64', managedPath: managed, env: { LOCALAPPDATA: dir } });
    assert.equal(again.ok, true);
    assert.equal(again.alreadyLatest, true);
    const reset = await resetEs({ status, managedPath: managed });
    assert.equal(reset.ok, true);
    assert.equal(existsSync(managed), false);
    assert.equal(reset.status.esSource, 'bundled');
  } finally {
    rmSync(dir, { recursive: true, force: true });
    resetHostCaches();
  }
});

test('updateEs refuses env override and checksum mismatches without replacing the old file', async () => {
  resetHostCaches();
  const dir = mkdtempSync(join(tmpdir(), 'everything-update-es-bad-'));
  const managed = join(dir, 'bin', 'es.exe');
  const zip = makeZip([{ name: 'es.exe', data: Buffer.concat([Buffer.from('MZ'), Buffer.alloc(2048, 4)]) }]);
  const assetUrl = 'https://api.github.com/repos/voidtools/ES/releases/assets/2';
  const { fetchImpl } = mockFetch({
    [ES_RELEASE_URL]: jsonReply({ tag_name: '1.1.1.40', assets: [{ name: 'ES-1.1.1.40.x64.zip', size: zip.length, url: assetUrl, digest: 'sha256:' + '0'.repeat(64) }] }),
    [assetUrl]: bufferReply(zip),
  });
  const status = async () => ({ platform: 'win32', installed: true, esVersion: '1.1.0.27', esSource: 'bundled', managedEsPath: managed });
  try {
    const override = await updateEs({ fetchImpl, status: async () => ({ platform: 'win32', esSource: 'env', esVersion: '1.1.0.27' }), managedPath: managed, env: { LOCALAPPDATA: dir } });
    assert.equal(override.ok, false);
    assert.equal(override.code, 'env-override');
    const bad = await updateEs({ fetchImpl, status, run: async () => runSuccess('1.1.1.40'), arch: 'x64', managedPath: managed, env: { LOCALAPPDATA: dir } });
    assert.equal(bad.ok, false);
    assert.equal(bad.code, 'update-checksum');
    assert.equal(existsSync(managed), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    resetHostCaches();
  }
});

test('updateEverything uses winget for stable and verifies the new file version', async () => {
  resetHostCaches();
  const stableHash = 'c'.repeat(64);
  const { fetchImpl } = mockFetch({
    [DOWNLOADS_URL]: bufferReply(SAMPLE_HTML),
    'https://www.voidtools.com/Everything-1.4.1.1032.sha256': bufferReply(`${stableHash} *Everything-1.4.1.1032.x64-Setup.exe\n`),
    'https://www.voidtools.com/Everything-1.5.0.1427b.sha256': bufferReply(`${'d'.repeat(64)} *Everything-1.5.0.1427b.x64-Setup.exe\n`),
  });
  let statusCalls = 0;
  const status = async () => {
    statusCalls += 1;
    return {
      platform: 'win32', installed: true, running: true, wingetPath: 'C:\\winget.exe',
      exePath: 'C:\\Program Files\\Everything\\Everything.exe',
      everythingVersion: statusCalls === 1 ? '1.4.1.1030' : '1.4.1.1030',
      esVersion: '1.1.1.40', esSource: 'managed',
    };
  };
  const run = async (program, args) => {
    if (program === 'C:\\winget.exe') {
      assert.equal(args[0], 'upgrade');
      assert.ok(args.includes('voidtools.Everything'));
      return runSuccess('Successfully upgraded');
    }
    if (args.includes('-Command')) return runSuccess('1.4.1.1032\r\n');
    throw new Error('unexpected run: ' + program + ' ' + args.join(' '));
  };
  try {
    const result = await updateEverything({ fetchImpl, status, run, channel: 'stable', arch: 'x64', env: { SystemRoot: 'C:\\Windows' }, exists: () => true });
    assert.equal(result.ok, true);
    assert.equal(result.method, 'winget');
    assert.equal(result.version, '1.4.1.1032');
    assert.equal(statusCalls, 2);
  } finally {
    resetHostCaches();
  }
});

test('updateEverything downloads and launches a verified beta installer and refuses mismatches', async () => {
  resetHostCaches();
  const dir = mkdtempSync(join(tmpdir(), 'everything-update-beta-'));
  const installer = Buffer.from('fake-everything-installer-bytes');
  const installerHash = sha256Hex(installer);
  const installerUrl = 'https://www.voidtools.com/Everything-1.5.0.1427b.x64-Setup.exe';
  const { fetchImpl } = mockFetch({
    [DOWNLOADS_URL]: bufferReply(SAMPLE_HTML),
    'https://www.voidtools.com/Everything-1.4.1.1032.sha256': bufferReply(`${'c'.repeat(64)} *Everything-1.4.1.1032.x64-Setup.exe\n`),
    'https://www.voidtools.com/Everything-1.5.0.1427b.sha256': bufferReply(`${installerHash} *Everything-1.5.0.1427b.x64-Setup.exe\n`),
    [installerUrl]: bufferReply(installer),
  });
  const status = async () => ({
    platform: 'win32', installed: true, running: true, wingetPath: null,
    exePath: 'C:\\Program Files\\Everything\\Everything.exe', everythingVersion: '1.5.0.1423b',
    esVersion: '1.1.1.40', esSource: 'managed',
  });
  const launches = [];
  const launch = async (file) => { launches.push(file); return { ok: true }; };
  try {
    const result = await updateEverything({ fetchImpl, status, channel: 'beta', arch: 'x64', downloadDir: dir, launch });
    assert.equal(result.ok, true);
    assert.equal(result.launched, true);
    assert.equal(result.method, 'installer');
    assert.equal(result.version, '1.5.0.1427b');
    assert.equal(result.path, join(dir, 'Updates', 'Everything-1.5.0.1427b.x64-Setup.exe'));
    assert.deepEqual(readFileSync(result.path), installer);
    assert.deepEqual(launches, [result.path]);
    const latest = await updateEverything({ fetchImpl, status: async () => ({ ...(await status()), everythingVersion: '1.5.0.1427b' }), channel: 'beta', arch: 'x64', downloadDir: dir, launch });
    assert.equal(latest.ok, true);
    assert.equal(latest.alreadyLatest, true);
    assert.equal(launches.length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    resetHostCaches();
  }
});

test('readFileVersion caches the PowerShell file version lookup', async () => {
  resetHostCaches();
  let calls = 0;
  const run = async (program, args) => { calls += 1; assert.ok(args.includes('-Command')); return runSuccess('1.5.0.1427b\r\n'); };
  const deps = { run, env: { SystemRoot: 'C:\\Windows' }, exists: (candidate) => candidate.endsWith('powershell.exe'), now: () => 1000 };
  assert.equal(await readFileVersion('C:\\Program Files\\Everything\\Everything.exe', deps), '1.5.0.1427b');
  assert.equal(await readFileVersion('C:\\Program Files\\Everything\\Everything.exe', deps), '1.5.0.1427b');
  assert.equal(calls, 1);
  resetHostCaches();
});

test('updateEverything refuses to launch an installer with a missing or mismatched checksum', async () => {
  resetHostCaches();
  const dir = mkdtempSync(join(tmpdir(), 'everything-update-checksum-'));
  const installer = Buffer.from('installer-bytes');
  const installerUrl = 'https://www.voidtools.com/Everything-1.5.0.1427b.x64-Setup.exe';
  const { fetchImpl } = mockFetch({
    [DOWNLOADS_URL]: bufferReply(SAMPLE_HTML),
    'https://www.voidtools.com/Everything-1.4.1.1032.sha256': bufferReply(''),
    'https://www.voidtools.com/Everything-1.5.0.1427b.sha256': bufferReply(`${'0'.repeat(64)} *Everything-1.5.0.1427b.x64-Setup.exe\n`),
    [installerUrl]: bufferReply(installer),
  });
  const status = async () => ({
    platform: 'win32', installed: true, running: true, wingetPath: null,
    exePath: 'C:\\Program Files\\Everything\\Everything.exe', everythingVersion: '1.5.0.1423b',
    esVersion: '1.1.1.40', esSource: 'managed',
  });
  const launches = [];
  const launch = async (file) => { launches.push(file); return { ok: true }; };
  try {
    const mismatch = await updateEverything({ fetchImpl, status, channel: 'beta', arch: 'x64', downloadDir: dir, launch });
    assert.equal(mismatch.ok, false);
    assert.equal(mismatch.code, 'update-checksum');
    assert.equal(launches.length, 0);
    assert.equal(existsSync(join(dir, 'Updates', 'Everything-1.5.0.1427b.x64-Setup.exe')), false);
    resetUpdateCaches();
    const missing = await updateEverything({ fetchImpl, status: async () => ({ ...(await status()), everythingVersion: '1.4.1.1030' }), channel: 'stable', arch: 'x64', downloadDir: dir, launch, method: 'installer' });
    assert.equal(missing.ok, false);
    assert.equal(missing.code, 'update-checksum');
    assert.equal(launches.length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    resetHostCaches();
  }
});

test('GitHub proxy prefixes are parsed, normalized and applied to ES release discovery', async () => {
  assert.deepEqual(normalizeGhProxies({ EVERYTHING_GH_PROXY: 'https://a.example, https://b.example/gh/, bad, https://t.example/{url}' }), [
    'https://a.example/', 'https://b.example/gh/', 'https://t.example/{url}',
  ]);
  assert.deepEqual(normalizeGhProxies({ GH_PROXY: 'https://legacy.example' }), ['https://legacy.example/']);
  assert.deepEqual(normalizeGhProxies({}), []);
  assert.equal(proxyUrl('https://a.example/', 'https://github.com/x'), 'https://a.example/https://github.com/x');
  assert.equal(proxyUrl('https://t.example/?u={url}', 'https://github.com/x'), 'https://t.example/?u=https://github.com/x');

  resetHostCaches();
  const proxy = 'https://mirror.example/';
  const release = {
    tag_name: '1.1.1.40',
    assets: [{ name: 'ES-1.1.1.40.x64.zip', size: 123, url: 'https://api.github.com/repos/voidtools/ES/releases/assets/9', browser_download_url: 'https://github.com/voidtools/ES/releases/download/1.1.1.40/ES-1.1.1.40.x64.zip', digest: 'sha256:' + 'a'.repeat(64) }],
  };
  const { fetchImpl, calls } = mockFetch({
    [proxy + SOURCE_ES_LATEST_URL]: jsonReply(release),
  });
  const result = await getLatestEsRelease({ fetchImpl, arch: 'x64', env: { EVERYTHING_GH_PROXY: proxy } });
  assert.equal(result.version, '1.1.1.40');
  assert.equal(result.url, release.assets[0].browser_download_url);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, proxy + SOURCE_ES_LATEST_URL, 'configured proxy is tried first');
  resetHostCaches();
});

test('ES release discovery falls back to direct API and then the release page', async () => {
  resetHostCaches();
  const proxy = 'https://mirror.example/';
  const release = {
    tag_name: '1.1.1.40',
    assets: [{ name: 'ES-1.1.1.40.x64.zip', size: 123, url: 'https://api.github.com/repos/voidtools/ES/releases/assets/9', browser_download_url: 'https://github.com/voidtools/ES/releases/download/1.1.1.40/ES-1.1.1.40.x64.zip', digest: 'sha256:' + 'a'.repeat(64) }],
  };
  const { fetchImpl, calls } = mockFetch({
    [proxy + SOURCE_ES_LATEST_URL]: new Error('proxy down'),
    [SOURCE_ES_LATEST_URL]: jsonReply(release),
  });
  const direct = await getLatestEsRelease({ fetchImpl, arch: 'x64', env: { EVERYTHING_GH_PROXY: proxy } });
  assert.equal(direct.version, '1.1.1.40');
  assert.deepEqual(calls.map((call) => call.url), [proxy + SOURCE_ES_LATEST_URL, SOURCE_ES_LATEST_URL]);

  resetHostCaches();
  const pageMock = mockFetch({
    [proxy + SOURCE_ES_LATEST_URL]: new Error('api blocked'),
    [SOURCE_ES_LATEST_URL]: new Error('api blocked'),
    [proxy + ES_RELEASE_PAGE_URL]: bufferReply('<html><a href="/voidtools/ES/releases/tag/1.1.1.40">latest</a></html>'),
  });
  const page = await getLatestEsRelease({ fetchImpl: pageMock.fetchImpl, arch: 'x64', env: { EVERYTHING_GH_PROXY: proxy } });
  assert.equal(page.version, '1.1.1.40');
  assert.equal(page.url, 'https://github.com/voidtools/ES/releases/download/1.1.1.40/ES-1.1.1.40.x64.zip');
  assert.equal(page.apiUrl, null);
  assert.equal(page.sha256, null);
  resetHostCaches();
});

test('updateEs downloads the release asset through the configured GitHub proxy', async () => {
  resetHostCaches();
  const dir = mkdtempSync(join(tmpdir(), 'everything-update-es-proxy-'));
  const managed = join(dir, 'bin', 'es.exe');
  const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(2048, 9)]);
  const zip = makeZip([{ name: 'es.exe', data: exe }]);
  const proxy = 'https://mirror.example/';
  const browserUrl = 'https://github.com/voidtools/ES/releases/download/1.1.1.40/ES-1.1.1.40.x64.zip';
  const { fetchImpl, calls } = mockFetch({
    [proxy + SOURCE_ES_LATEST_URL]: jsonReply({
      tag_name: '1.1.1.40',
      assets: [{ name: 'ES-1.1.1.40.x64.zip', size: zip.length, url: 'https://api.github.com/repos/voidtools/ES/releases/assets/11', browser_download_url: browserUrl, digest: 'sha256:' + sha256Hex(zip) }],
    }),
    [proxy + browserUrl]: bufferReply(zip),
  });
  const status = async () => ({ platform: 'win32', installed: true, esVersion: '1.1.0.27', esSource: 'bundled' });
  try {
    const result = await updateEs({
      fetchImpl, status, run: async () => runSuccess('1.1.1.40\r\n'), arch: 'x64', managedPath: managed,
      env: { LOCALAPPDATA: dir, EVERYTHING_GH_PROXY: proxy },
    });
    assert.equal(result.ok, true);
    assert.equal(result.version, '1.1.1.40');
    assert.deepEqual(readFileSync(managed), exe);
    assert.equal(calls.length, 2);
    assert.ok(calls.every((call) => call.url.startsWith(proxy)), 'both metadata and asset use the proxy first');
  } finally {
    rmSync(dir, { recursive: true, force: true });
    resetHostCaches();
  }
});

test('updateEverything switches to older stable only with allowDowngrade and skips winget', async () => {
  resetHostCaches();
  const dir = mkdtempSync(join(tmpdir(), 'everything-downgrade-'));
  const installer = Buffer.from('stable-installer-bytes');
  const stableUrl = 'https://www.voidtools.com/Everything-1.4.1.1032.x64-Setup.exe';
  const { fetchImpl } = mockFetch({
    [DOWNLOADS_URL]: bufferReply(SAMPLE_HTML),
    'https://www.voidtools.com/Everything-1.4.1.1032.sha256': bufferReply(`${sha256Hex(installer)} *Everything-1.4.1.1032.x64-Setup.exe\n`),
    'https://www.voidtools.com/Everything-1.5.0.1427b.sha256': bufferReply(''),
    [stableUrl]: bufferReply(installer),
  });
  const status = async () => ({
    platform: 'win32', installed: true, running: true, wingetPath: 'C:\\winget.exe',
    exePath: 'C:\\Program Files\\Everything\\Everything.exe', everythingVersion: '1.5.0.1427b',
    esVersion: '1.1.1.40', esSource: 'managed',
  });
  let wingetCalls = 0;
  const launches = [];
  const run = async (program, args) => {
    if (program === 'C:\\winget.exe') { wingetCalls += 1; return runSuccess(''); }
    if (args.includes('-Command')) return runSuccess('1.5.0.1427b');
    throw new Error('unexpected run: ' + program);
  };
  const launch = async (file) => { launches.push(file); return { ok: true }; };
  try {
    const blocked = await updateEverything({ fetchImpl, status, run, channel: 'stable', arch: 'x64', downloadDir: dir, launch });
    assert.equal(blocked.ok, true);
    assert.equal(blocked.alreadyLatest, true);
    assert.equal(blocked.currentNewer, true);
    assert.equal(wingetCalls, 0);
    assert.equal(launches.length, 0);
    const switched = await updateEverything({ fetchImpl, status, run, channel: 'stable', arch: 'x64', downloadDir: dir, launch, allowDowngrade: true });
    assert.equal(switched.ok, true);
    assert.equal(switched.launched, true);
    assert.equal(switched.downgraded, true);
    assert.equal(switched.version, '1.4.1.1032');
    assert.equal(wingetCalls, 0, 'a downgrade cannot use winget upgrade');
    assert.equal(launches.length, 1);
    assert.deepEqual(readFileSync(switched.path), installer);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    resetHostCaches();
  }
});

test('update progress reports the active phase and cancel aborts the installer download', async () => {
  resetHostCaches();
  const dir = mkdtempSync(join(tmpdir(), 'everything-cancel-'));
  const installerUrl = 'https://www.voidtools.com/Everything-1.5.0.1427b.x64-Setup.exe';
  let installerStarted = false;
  const { fetchImpl } = mockFetch({
    [DOWNLOADS_URL]: bufferReply(SAMPLE_HTML),
    'https://www.voidtools.com/Everything-1.4.1.1032.sha256': bufferReply(''),
    'https://www.voidtools.com/Everything-1.5.0.1427b.sha256': bufferReply(`${'d'.repeat(64)} *Everything-1.5.0.1427b.x64-Setup.exe\n`),
    [installerUrl]: (url, init) => {
      installerStarted = true;
      return new Promise((resolve, reject) => {
        const onAbort = () => { const error = new Error('aborted'); error.name = 'AbortError'; reject(error); };
        if (init && init.signal && init.signal.aborted) onAbort();
        else if (init && init.signal) init.signal.addEventListener('abort', onAbort, { once: true });
      });
    },
  });
  const status = async () => ({
    platform: 'win32', installed: true, running: true, wingetPath: null,
    exePath: 'C:\\Program Files\\Everything\\Everything.exe', everythingVersion: '1.5.0.1423b',
    esVersion: '1.1.1.40', esSource: 'managed',
  });
  const launches = [];
  try {
    const pending = updateEverything({ fetchImpl, status, channel: 'beta', arch: 'x64', downloadDir: dir, launch: async (file) => { launches.push(file); return { ok: true }; } });
    for (let attempt = 0; attempt < 200 && !installerStarted; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    assert.equal(installerStarted, true);
    const progress = getUpdateProgress();
    assert.equal(progress.active, true);
    assert.equal(progress.job.action, 'update-everything');
    assert.equal(progress.job.channel, 'beta');
    assert.equal(progress.job.phase, 'downloading');
    assert.equal(progress.job.canCancel, true);
    const cancelled = cancelActiveUpdate();
    assert.equal(cancelled.ok, true);
    const result = await pending;
    assert.equal(result.ok, false);
    assert.equal(result.code, 'cancelled');
    assert.equal(launches.length, 0);
    assert.equal(getUpdateProgress().active, false);
    assert.equal(getUpdateProgress().job, null);
    assert.equal(cancelActiveUpdate().code, 'no-active-update');
  } finally {
    rmSync(dir, { recursive: true, force: true });
    resetHostCaches();
  }
});
