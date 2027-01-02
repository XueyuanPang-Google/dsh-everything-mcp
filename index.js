/** Host half of the Everything bundle: a small local HTTP action bridge for the Client UI. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROUTE_PATH = '/everything-mcp/actions';
const BUNDLED_ES_PATH = path.join(HERE, 'server', 'bin', 'es.exe');
function esPath() {
  const configured = typeof process.env.EVERYTHING_ES_PATH === 'string' ? process.env.EVERYTHING_ES_PATH.trim() : '';
  return configured || BUNDLED_ES_PATH;
}
const WEBSITE_URL = 'https://www.voidtools.com/';
const DOWNLOAD_URL = 'https://www.voidtools.com/downloads/';
const DOWNLOAD_FOLDER_NAME = 'Everything';
const DOWNLOADS_KNOWN_FOLDER_GUID = '{374DE290-123F-4565-9164-39C4925E467B}';
const USER_SHELL_FOLDERS_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders';
const SHELL_FOLDERS_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Shell Folders';
const STATUS_CACHE_TTL_MS = 2000;
const WINGET_CACHE_TTL_MS = 60000;
const DOWNLOAD_DIR_CACHE_TTL_MS = 60000;

let statusCache = null;
let statusInflight = null;
let wingetCache = null;
let wingetInflight = null;
let downloadDirCache = null;
let downloadDirInflight = null;

export function resetHostCaches() {
  statusCache = null;
  statusInflight = null;
  wingetCache = null;
  wingetInflight = null;
  downloadDirCache = null;
  downloadDirInflight = null;
}

function exeCandidates(env = process.env) {
  return [
    env.EVERYTHING_EXE_PATH,
    'C:\\Program Files\\Everything\\Everything.exe',
    'C:\\Program Files (x86)\\Everything\\Everything.exe',
  ].map((candidate) => (typeof candidate === 'string' ? candidate.trim() : candidate)).filter(Boolean);
}
const ACTIONS = new Set(['status', 'install', 'download', 'start']);

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function firstLine(text) {
  return String(text ?? '').trim().split(/\r?\n/)[0] || null;
}

export function cleanOutput(text) {
  return String(text ?? '')
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== '')
    .join('\n')
    .trim();
}

/** PATH entries to search: trim quotes, ignore empty and relative entries (they would resolve against the process cwd). */
export function pathSearchDirs(pathEnv) {
  const dirs = [];
  for (const rawDir of String(pathEnv ?? '').split(path.delimiter)) {
    const dir = rawDir.trim().replace(/^"(.*)"$/, '$1').trim();
    if (dir === '' || !path.isAbsolute(dir)) continue;
    dirs.push(dir);
  }
  return dirs;
}

export function locateExe({ candidates, pathEnv, env = process.env } = {}) {
  const list = candidates ?? exeCandidates(env);
  for (const candidate of list) {
    if (typeof candidate === 'string' && candidate !== '' && existsSync(candidate)) return candidate;
  }
  const rawPath = pathEnv ?? (env.PATH || env.Path || '');
  for (const dir of pathSearchDirs(rawPath)) {
    const candidate = path.join(dir, 'Everything.exe');
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/** Absolute path of a Windows system tool; never resolved through a relative PATH or cwd. */
function systemTool(name, env = process.env, exists = existsSync) {
  const root = typeof env.SystemRoot === 'string' ? env.SystemRoot.trim() : '';
  if (root === '' || !path.win32.isAbsolute(root)) return null;
  const candidate = path.win32.join(root, 'System32', name);
  return exists(candidate) ? candidate : null;
}

export function isLoopbackAddress(address) {
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
}

/** Whether a Host header names a loopback authority (desktop forwarding uses the local target host). */
export function isLoopbackHost(hostHeader) {
  if (typeof hostHeader !== 'string' || hostHeader.trim() === '') return false;
  try {
    const hostname = new URL('http://' + hostHeader).hostname.toLowerCase();
    return hostname === 'localhost' || hostname === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(hostname);
  } catch {
    return false;
  }
}

/** Desktop forwarding removes Origin; when an Origin is present it must match Host after WHATWG normalization. */
export function sameOriginIfPresent(origin, hostHeader) {
  if (typeof origin !== 'string' || origin === '') return true;
  if (typeof hostHeader !== 'string' || hostHeader === '') return false;
  try {
    const originUrl = new URL(origin);
    if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') return false;
    const expected = new URL(originUrl.protocol + '//' + hostHeader);
    return originUrl.host === expected.host;
  } catch {
    return false;
  }
}

function redactStatus(status) {
  const safe = { ...status, local: false };
  delete safe.exePath;
  delete safe.esPath;
  delete safe.wingetPath;
  delete safe.downloadDir;
  delete safe.esError;
  return safe;
}

function terminateProcessTree(child) {
  if (!child || !child.pid) return;
  if (process.platform === 'win32') {
    const taskkill = systemTool('taskkill.exe');
    if (taskkill) {
      try {
        const killer = spawn(taskkill, ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        killer.on('error', () => {});
        killer.unref();
      } catch { /* fall back to child.kill below */ }
    }
  }
  try { child.kill(); } catch { /* already gone */ }
}

function runCommand(program, args, { timeoutMs = 30000, maxOutput = 200000 } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(program, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
      resolve({ ok: false, code: null, stdout: '', stderr: '', failure: String(error?.message ?? error) });
      return;
    }
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timedOut = false;
    let forceTimer = null;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (forceTimer !== null) clearTimeout(forceTimer);
      resolve(result);
    };
    const terminate = (failure) => {
      terminateProcessTree(child);
      try { child.stdout?.destroy(); } catch { /* ignore */ }
      try { child.stderr?.destroy(); } catch { /* ignore */ }
      if (forceTimer === null) {
        forceTimer = setTimeout(() => finish({ ok: false, code: null, stdout, stderr, failure }), 2000);
      }
    };
    const timer = setTimeout(() => {
      timedOut = true;
      terminate(`timed out after ${timeoutMs} ms`);
    }, timeoutMs);
    if (child.stdout) {
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => {
        stdout = (stdout + chunk).slice(-maxOutput);
      });
    }
    if (child.stderr) {
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (chunk) => {
        stderr = (stderr + chunk).slice(-maxOutput);
      });
    }
    child.on('error', (error) => finish({
      ok: false, code: null, stdout, stderr, failure: String(error?.message ?? error),
    }));
    child.on('close', (code, signal) => finish({
      ok: code === 0 && !timedOut,
      code,
      stdout,
      stderr,
      failure: timedOut ? `timed out after ${timeoutMs} ms` : signal ? `terminated (${signal})` : undefined,
    }));
  });
}

/** Resolve winget.exe, caching the probe so polling status does not spawn where.exe every time. */
export async function findWinget({ env = process.env, run = runCommand, exists = existsSync, fresh = false, now = Date.now, ttlMs = WINGET_CACHE_TTL_MS } = {}) {
  if (!fresh) {
    if (wingetCache && now() < wingetCache.expiresAt) return wingetCache.value;
    if (wingetInflight) return wingetInflight;
  }
  const probe = (async () => {
    const whereExe = systemTool('where.exe', env, exists);
    if (whereExe) {
      const where = await run(whereExe, ['winget'], { timeoutMs: 8000 });
      if (where.ok) {
        const found = (firstLine(where.stdout) ?? '').trim();
        if (found !== '' && path.win32.isAbsolute(found) && exists(found)) return found;
      }
    }
    const local = typeof env.LOCALAPPDATA === 'string' ? env.LOCALAPPDATA.trim() : '';
    if (local === '' || !path.win32.isAbsolute(local)) return null;
    const alias = path.win32.join(local, 'Microsoft', 'WindowsApps', 'winget.exe');
    return exists(alias) ? alias : null;
  })();
  wingetInflight = probe;
  try {
    const value = await probe;
    if (wingetInflight === probe) wingetCache = { value, expiresAt: now() + ttlMs };
    return value;
  } finally {
    if (wingetInflight === probe) wingetInflight = null;
  }
}

/** Expand %VAR% references using a case-insensitive Windows-style environment lookup. */
export function expandEnvVariables(value, env = process.env) {
  return String(value ?? '').replace(/%([^%]+)%/g, (match, name) => {
    const wanted = String(name).toLowerCase();
    for (const [key, entry] of Object.entries(env)) {
      if (key.toLowerCase() === wanted && typeof entry === 'string' && entry !== '') return entry;
    }
    return match;
  });
}

/** Extract a REG_SZ / REG_EXPAND_SZ value from `reg query` output. */
export function parseRegQueryValue(text, valueName) {
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length <= valueName.length) continue;
    if (trimmed.slice(0, valueName.length).toLowerCase() !== valueName.toLowerCase()) continue;
    const rest = trimmed.slice(valueName.length);
    if (!/^\s/.test(rest)) continue;
    const match = /^\s+REG_[A-Z0-9_]+\s+(.+)$/i.exec(rest);
    if (!match) continue;
    const data = match[1].trim();
    if (data !== '') return data;
  }
  return null;
}

/** Windows Known Folder for Downloads (honours OneDrive / folder redirection); null when unavailable. */
async function resolveKnownDownloadsFolder({ env = process.env, run = runCommand, exists = existsSync } = {}) {
  const regExe = systemTool('reg.exe', env, exists);
  if (regExe) {
    for (const [key, expand] of [[USER_SHELL_FOLDERS_KEY, true], [SHELL_FOLDERS_KEY, false]]) {
      const result = await run(regExe, ['query', key, '/v', DOWNLOADS_KNOWN_FOLDER_GUID], { timeoutMs: 5000 });
      if (!result.ok) continue;
      const raw = parseRegQueryValue(result.stdout, DOWNLOADS_KNOWN_FOLDER_GUID);
      if (!raw) continue;
      const value = (expand ? expandEnvVariables(raw, env) : raw).trim();
      // A replacement character means reg.exe emitted the path in the OEM code page;
      // fall through to the UTF-8 PowerShell reader instead of using a garbled path.
      if (value === '' || value.includes('%') || value.includes('\uFFFD') || !path.win32.isAbsolute(value)) continue;
      return value;
    }
  }
  return resolveDownloadsFolderViaPowerShell({ env, run, exists });
}

/** UTF-8-safe fallback reader for non-ASCII profile paths that reg.exe garbles. */
async function resolveDownloadsFolderViaPowerShell({ env = process.env, run = runCommand, exists = existsSync } = {}) {
  const psExe = systemTool(path.win32.join('WindowsPowerShell', 'v1.0', 'powershell.exe'), env, exists);
  if (!psExe) return null;
  const script = `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; [Environment]::ExpandEnvironmentVariables([string][Microsoft.Win32.Registry]::GetValue('${USER_SHELL_FOLDERS_KEY}','${DOWNLOADS_KNOWN_FOLDER_GUID}'))`;
  const result = await run(psExe, ['-NoProfile', '-NonInteractive', '-Command', script], { timeoutMs: 8000 });
  if (!result.ok) return null;
  const value = (firstLine(result.stdout) ?? '').trim();
  if (value === '' || value.includes('%') || value.includes('\uFFFD') || !path.win32.isAbsolute(value)) return null;
  return value;
}

/** Resolve the installer folder under the user's known Downloads folder, falling back to homedir\\Downloads. */
export async function resolveDownloadDir({ fresh = false, now = Date.now, ttlMs = DOWNLOAD_DIR_CACHE_TTL_MS, env = process.env, platform = process.platform, run = runCommand, exists = existsSync, homedir } = {}) {
  if (!fresh) {
    if (downloadDirCache && now() < downloadDirCache.expiresAt) return downloadDirCache.value;
    if (downloadDirInflight) return downloadDirInflight;
  }
  const probe = (async () => {
    const home = homedir ?? os.homedir();
    if (platform !== 'win32') return path.join(home, 'Downloads', DOWNLOAD_FOLDER_NAME);
    try {
      const known = await resolveKnownDownloadsFolder({ env, run, exists });
      if (known) return path.win32.join(known, DOWNLOAD_FOLDER_NAME);
    } catch { /* fall through to the profile default */ }
    return path.win32.join(home, 'Downloads', DOWNLOAD_FOLDER_NAME);
  })();
  downloadDirInflight = probe;
  try {
    const value = await probe;
    if (downloadDirInflight === probe) downloadDirCache = { value, expiresAt: now() + ttlMs };
    return value;
  } finally {
    if (downloadDirInflight === probe) downloadDirInflight = null;
  }
}

let busyAction = null;

function presentStatus(snapshot) {
  return { ...snapshot, busy: busyAction };
}

async function probeStatus(options = {}) {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const exists = options.exists ?? existsSync;
  const run = options.run ?? runCommand;
  const locate = options.locateExe ?? locateExe;
  const resolveEsPath = options.resolveEsPath ?? esPath;
  const findWingetFn = options.findWinget ?? findWinget;
  const resolveDir = options.resolveDownloadDir ?? resolveDownloadDir;
  const exePath = locate({ env });
  const currentEsPath = resolveEsPath();
  const esExists = exists(currentEsPath);
  let esVersion = null;
  let esError = null;
  let everythingVersion = null;
  let running = false;
  if (esExists) {
    const version = await run(currentEsPath, ['-version'], { timeoutMs: 8000 });
    if (version.ok) esVersion = firstLine(version.stdout);
    const current = await run(currentEsPath, ['-get-everything-version'], { timeoutMs: 8000 });
    const value = firstLine(current.stdout);
    if (current.ok && value) {
      running = true;
      everythingVersion = value;
    } else {
      esError = firstLine(current.stderr) || current.failure || `es.exe exit ${current.code}`;
    }
  }
  const winget = platform === 'win32' ? await findWingetFn({ env, run, exists }) : null;
  const downloadDir = options.downloadDir ?? await resolveDir({ env, platform, run, exists });
  return {
    platform,
    installed: Boolean(exePath) || running,
    running,
    exePath,
    everythingVersion,
    esPath: currentEsPath,
    esExists,
    esVersion,
    esError,
    wingetAvailable: Boolean(winget),
    wingetPath: winget,
    downloadDir,
    websiteUrl: WEBSITE_URL,
    downloadUrl: DOWNLOAD_URL,
  };
}

export async function getStatus(options = {}) {
  const { fresh = false, allowStale = false, ttlMs = STATUS_CACHE_TTL_MS, now = Date.now } = options;
  if (!fresh) {
    if (statusCache && (allowStale || now() < statusCache.expiresAt)) return presentStatus(statusCache.value);
    if (statusInflight) return presentStatus(await statusInflight);
  }
  const probe = probeStatus(options);
  statusInflight = probe;
  try {
    const value = await probe;
    if (statusInflight === probe) statusCache = { value, expiresAt: now() + ttlMs };
    return presentStatus(value);
  } finally {
    if (statusInflight === probe) statusInflight = null;
  }
}

async function withBusy(name, operation) {
  if (busyAction !== null) {
    return { ok: false, code: 'busy', message: `Another Everything operation is still running: ${busyAction}.`, status: await getStatus({ allowStale: true }) };
  }
  busyAction = name;
  try {
    return await operation();
  } finally {
    busyAction = null;
  }
}

export async function listDownloadFiles(dir) {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const info = await stat(path.join(dir, entry.name));
      files.push({ name: entry.name, size: info.size });
    }
    return files;
  } catch {
    return [];
  }
}

const WINGET_INSTALL_BASE_ARGS = [
  'install', '--id', 'voidtools.Everything', '--exact', '--source', 'winget',
  '--accept-package-agreements', '--accept-source-agreements',
];
const WINGET_INSTALL_OPTIONAL_FLAGS = ['--silent', '--disable-interactivity'];
const WINGET_DOWNLOAD_BASE_ARGS = ['download', '--id', 'voidtools.Everything', '--exact', '--source', 'winget'];
const WINGET_DOWNLOAD_OPTIONAL_FLAGS = ['--disable-interactivity'];

/** Recognize winget errors that mean an optional flag is not supported by this (older) winget. */
export function isUnsupportedWingetFlagOutput(text) {
  const output = String(text ?? '');
  if (!/--silent\b|--disable-interactivity\b/i.test(output)) return false;
  return /unrecognized|unknown\s+(?:option|argument|command)|not\s+recognized|invalid\s+(?:option|argument|command)|unsupported|unexpected\s+(?:option|argument)|无法识别|无法辨认|未知(?:的)?(?:选项|参数|命令)|无效(?:的)?(?:选项|参数|命令)|不支持/i.test(output);
}

/** Run a winget command, dropping optional flags one by one when an older winget rejects them. */
export async function runWingetCompat(run, program, baseArgs, optionalFlags = [], runOptions = {}) {
  const flags = [...optionalFlags];
  const attempts = [];
  let lastResult = null;
  let usedFlags = flags;
  for (let count = flags.length; count >= 0; count -= 1) {
    usedFlags = flags.slice(0, count);
    const result = await run(program, [...baseArgs, ...usedFlags], runOptions);
    attempts.push({ ok: Boolean(result.ok), code: result.code ?? null, flags: [...usedFlags] });
    lastResult = result;
    if (result.ok || count === 0) break;
    const diagnostic = `${result.stdout ?? ''}\n${result.stderr ?? ''}\n${result.failure ?? ''}`;
    if (!isUnsupportedWingetFlagOutput(diagnostic)) break;
  }
  const omittedFlags = flags.filter((flag) => !usedFlags.includes(flag));
  return {
    ok: Boolean(lastResult?.ok),
    code: lastResult?.code ?? null,
    stdout: lastResult?.stdout ?? '',
    stderr: lastResult?.stderr ?? '',
    failure: lastResult?.failure,
    attempts,
    omittedFlags,
    degraded: omittedFlags.length > 0,
  };
}

/** Install only counts as success when winget exits cleanly AND Everything is detected afterwards. */
export function evaluateInstallResult({ outcome, after } = {}) {
  if (outcome?.ok && after?.installed) return { ok: true, message: 'Everything installation finished.' };
  if (outcome?.ok) {
    return {
      ok: false,
      code: 'verify-failed',
      message: 'winget reported success, but Everything was not detected afterwards. Check the winget output or install from the official download page.',
    };
  }
  const failure = outcome?.failure ? `: ${outcome.failure}` : ` (exit ${outcome?.code ?? 'unknown'})`;
  return { ok: false, code: 'winget-failed', message: `winget install failed${failure}.` };
}

/** Download only counts as success when winget exits cleanly AND fresh installer files appeared. */
export function evaluateDownloadResult({ outcome, newFiles = [] } = {}) {
  const created = Array.isArray(newFiles) ? newFiles : [];
  if (outcome?.ok && created.length > 0) return { ok: true, message: 'Everything installer downloaded.' };
  if (outcome?.ok) {
    return {
      ok: false,
      code: 'download-empty',
      message: 'winget reported success, but no new installer files appeared in the download folder.',
    };
  }
  const failure = outcome?.failure ? `: ${outcome.failure}` : ` (exit ${outcome?.code ?? 'unknown'})`;
  return { ok: false, code: 'winget-failed', message: `winget download failed${failure}.` };
}

export async function installEverything(deps = {}) {
  const platform = deps.platform ?? process.platform;
  const status = deps.status ?? getStatus;
  const run = deps.run ?? runCommand;
  if (platform !== 'win32') {
    return { ok: false, code: 'unsupported', message: 'Everything can only be installed on Windows.', status: await status({ fresh: true }) };
  }
  const before = await status({ fresh: true });
  if (before.installed) {
    return { ok: true, alreadyInstalled: true, message: 'Everything is already installed.', status: before };
  }
  if (!before.wingetPath) {
    return { ok: false, code: 'winget-missing', message: 'winget was not found on this machine. Use the official download page instead.', status: before };
  }
  const outcome = await withBusy('install', async () => runWingetCompat(
    run, before.wingetPath, WINGET_INSTALL_BASE_ARGS, WINGET_INSTALL_OPTIONAL_FLAGS, { timeoutMs: 300000 },
  ));
  if (outcome.code === 'busy') return outcome;
  const after = await status({ fresh: true });
  const verdict = evaluateInstallResult({ outcome, after });
  return {
    ...verdict,
    exitCode: outcome.code ?? null,
    output: cleanOutput(`${outcome.stdout ?? ''}\n${outcome.stderr ?? ''}`).slice(-4000),
    attempts: outcome.attempts,
    omittedFlags: outcome.omittedFlags,
    status: after,
  };
}

export async function downloadEverything(deps = {}) {
  const platform = deps.platform ?? process.platform;
  const status = deps.status ?? getStatus;
  const run = deps.run ?? runCommand;
  const resolveDir = deps.resolveDownloadDir ?? resolveDownloadDir;
  if (platform !== 'win32') {
    return { ok: false, code: 'unsupported', message: 'Everything can only be downloaded on Windows.', status: await status({ fresh: true }) };
  }
  const before = await status({ fresh: true });
  if (!before.wingetPath) {
    return { ok: false, code: 'winget-missing', message: 'winget was not found on this machine. Use the official download page instead.', status: before };
  }
  const downloadDir = deps.downloadDir ?? await resolveDir({ env: deps.env, platform, run, exists: deps.exists });
  const outcome = await withBusy('download', async () => {
    await mkdir(downloadDir, { recursive: true });
    const previous = new Map((await listDownloadFiles(downloadDir)).map((file) => [file.name, file.size]));
    const result = await runWingetCompat(run, before.wingetPath, [
      ...WINGET_DOWNLOAD_BASE_ARGS, '--download-directory', downloadDir, '--accept-source-agreements',
    ], WINGET_DOWNLOAD_OPTIONAL_FLAGS, { timeoutMs: 180000 });
    const files = await listDownloadFiles(downloadDir);
    const newFiles = files.filter((file) => !previous.has(file.name) || previous.get(file.name) !== file.size);
    return { result, files, newFiles };
  });
  if (outcome.code === 'busy') return outcome;
  const { result, files, newFiles } = outcome;
  const verdict = evaluateDownloadResult({ outcome: result, newFiles });
  return {
    ...verdict,
    exitCode: result.code ?? null,
    output: cleanOutput(`${result.stdout ?? ''}\n${result.stderr ?? ''}`).slice(-3000),
    downloadDir,
    files: newFiles.length > 0 ? newFiles : files,
    attempts: result.attempts,
    omittedFlags: result.omittedFlags,
    status: await status({ fresh: true }),
  };
}

function launchDetached(exe) {
  return new Promise((resolve) => {
    let child;
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    try {
      child = spawn(exe, [], { detached: true, stdio: 'ignore', windowsHide: false });
    } catch (error) {
      finish({ ok: false, message: String(error?.message ?? error) });
      return;
    }
    child.once('error', (error) => finish({ ok: false, message: String(error?.message ?? error) }));
    child.once('spawn', () => {
      child.unref();
      finish({ ok: true });
    });
  });
}

async function startEverything() {
  const exe = locateExe();
  if (!exe) {
    return { ok: false, code: 'not-installed', message: 'Everything is not installed.', status: await getStatus() };
  }
  return withBusy('start', async () => {
    const launched = await launchDetached(exe);
    if (!launched.ok) {
      return { ok: false, code: 'spawn-failed', message: `Could not start Everything: ${launched.message}`, status: await getStatus() };
    }
    let status = await getStatus({ fresh: true });
    for (let i = 0; i < 8 && !status.running; i += 1) {
      await delay(500);
      status = await getStatus({ fresh: true });
    }
    return {
      ok: status.running,
      code: status.running ? undefined : 'start-failed',
      message: status.running ? 'Everything started.' : 'Everything was launched, but its index is not reachable yet. Try checking again in a moment.',
      status,
    };
  });
}

export async function handleAction(action) {
  if (action === 'status') return getStatus();
  if (action === 'install') return installEverything();
  if (action === 'download') return downloadEverything();
  if (action === 'start') return startEverything();
  return { ok: false, code: 'invalid-action', message: 'Unknown action.' };
}

export function createActionHandler() {
  return async function handle(req, res) {
    const send = (statusCode, payload, extraHeaders = {}) => {
      if (res.writableEnded || res.destroyed) return;
      const body = JSON.stringify(payload);
      res.writeHead(statusCode, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'content-length': Buffer.byteLength(body),
        ...extraHeaders,
      });
      res.end(body);
    };
    if (req.method !== 'POST') {
      send(405, { ok: false, code: 'method-not-allowed', message: 'POST required.' }, { allow: 'POST' });
      return;
    }
    try {
      const host = typeof req.headers.host === 'string' ? req.headers.host : '';
      if (host === '') {
        send(400, { ok: false, code: 'bad-host', message: 'Missing Host header.' });
        return;
      }
      // Desktop forwards requests with Origin removed; the web server's own trust fence handles
      // authenticated browser requests, so only a present Origin is checked for normalization.
      if (!sameOriginIfPresent(req.headers.origin, host)) {
        send(403, { ok: false, code: 'forbidden', message: 'Cross-origin requests are not allowed.' });
        return;
      }
      if (String(req.headers['sec-fetch-site'] || '').toLowerCase() === 'cross-site') {
        send(403, { ok: false, code: 'forbidden', message: 'Cross-site requests are not allowed.' });
        return;
      }
      const mediaType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (mediaType !== 'application/json') {
        send(415, { ok: false, code: 'unsupported-media-type', message: 'Use application/json.' }, { connection: 'close' });
        return;
      }
      const declaredLength = Number(req.headers['content-length']);
      if (Number.isFinite(declaredLength) && declaredLength > 16384) {
        send(413, { ok: false, code: 'payload-too-large', message: 'Request body is too large.' }, { connection: 'close' });
        return;
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += buffer.length;
        if (size > 16384) {
          send(413, { ok: false, code: 'payload-too-large', message: 'Request body is too large.' }, { connection: 'close' });
          return;
        }
        chunks.push(buffer);
      }
      let payload;
      try { payload = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch {
        send(400, { ok: false, code: 'invalid-json', message: 'Request body is not valid JSON.' });
        return;
      }
      const action = payload && typeof payload === 'object' ? payload.action : undefined;
      if (!ACTIONS.has(action)) {
        send(400, { ok: false, code: 'invalid-action', message: 'Unknown action.' });
        return;
      }
      const local = isLoopbackHost(host);
      if (action !== 'status' && !local) {
        send(403, { ok: false, code: 'local-only', message: 'This action is only available from the local machine.' });
        return;
      }
      let result = await handleAction(action);
      if (action === 'status') result = { ...(local ? result : redactStatus(result)), local };
      send(200, result);
    } catch (error) {
      console.error('[everything-mcp] action failed:', error);
      send(500, { ok: false, code: 'internal', message: 'Unexpected error while handling the Everything action.' });
    }
  };
}

export const inject = ['webServer'];

export function apply(ctx) {
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: ROUTE_PATH,
      auth: 'required',
      handler: createActionHandler(),
    }), 'everything-mcp: action route');
  });
}
