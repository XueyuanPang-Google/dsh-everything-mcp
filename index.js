/** Host half of the Everything bundle: a small local HTTP action bridge for the Client UI. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { esPathInfo, locateEverythingExe, managedEsPath, resolveEsPath } from './lib/everything-paths.mjs';
import { systemTool, terminateProcessTree } from './lib/system-tool.mjs';
import { cleanOutput, firstLine } from './lib/text.mjs';
import { compareVersions } from './lib/versions.mjs';
import { extractZipEntry } from './lib/zip.mjs';
import { downloadBuffer, getEverythingCatalog, getLatestEsRelease, getLatestPluginRelease, normalizeGhProxies, proxyUrl, resetUpdateCaches, sha256Hex } from './lib/update-sources.mjs';

export { pathSearchDirs } from './lib/everything-paths.mjs';
export { cleanOutput };
export { compareVersions } from './lib/versions.mjs';
export { resetUpdateCaches } from './lib/update-sources.mjs';
export { managedEsPath, esPathInfo } from './lib/everything-paths.mjs';

const ROUTE_PATH = '/everything-mcp/actions';
function esPath() {
  return resolveEsPath();
}
const WEBSITE_URL = 'https://www.voidtools.com/';
const DOWNLOAD_URL = 'https://www.voidtools.com/downloads/';
const DOWNLOAD_FOLDER_NAME = 'Everything';
const DOWNLOADS_KNOWN_FOLDER_GUID = '{374DE290-123F-4565-9164-39C4925E467B}';
const USER_SHELL_FOLDERS_SUBKEY = 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders';
const USER_SHELL_FOLDERS_KEY = 'HKCU\\' + USER_SHELL_FOLDERS_SUBKEY;
const SHELL_FOLDERS_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Shell Folders';
const STATUS_CACHE_TTL_MS = 2000;
const WINGET_CACHE_TTL_MS = 60000;
const DOWNLOAD_DIR_CACHE_TTL_MS = 60000;
const FILE_VERSION_CACHE_TTL_MS = 10 * 60 * 1000;
const UPDATE_FETCH_TIMEOUT_MS = 20000;
const UPDATE_DOWNLOAD_TIMEOUT_MS = 60000;
const ES_ARCHIVE_MAX_BYTES = 5 * 1024 * 1024;
const EVERYTHING_INSTALLER_MAX_BYTES = 120 * 1024 * 1024;

let statusCache = null;
let statusInflight = null;
let wingetCache = null;
let wingetInflight = null;
let downloadDirCache = null;
let downloadDirInflight = null;
let fileVersionCache = null;

export function resetHostCaches() {
  statusCache = null;
  statusInflight = null;
  wingetCache = null;
  wingetInflight = null;
  downloadDirCache = null;
  downloadDirInflight = null;
  fileVersionCache = null;
  resetUpdateCaches();
}

const ACTIONS = new Set(['status', 'install', 'download', 'start', 'updates', 'update-progress', 'cancel-update', 'update-es', 'reset-es', 'update-everything']);

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Locate Everything.exe from explicit candidates or absolute PATH entries (shared with the MCP server). */
export function locateExe(options = {}) {
  return locateEverythingExe(options);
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

/** Whether a request comes from the local machine: loopback TCP peer, loopback Host, no proxy forwarding headers. */
export function isLocalRequest(req) {
  const headers = req?.headers ?? {};
  if (!isLoopbackHost(headers.host)) return false;
  if (headers['x-forwarded-for'] || headers.forwarded || headers['x-real-ip']) return false;
  const remote = req?.socket?.remoteAddress;
  if (typeof remote === 'string' && remote !== '' && !isLoopbackAddress(remote)) return false;
  return true;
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
  delete safe.managedEsPath;
  delete safe.wingetPath;
  delete safe.downloadDir;
  delete safe.esError;
  return safe;
}

function runCommand(program, args, { timeoutMs = 30000, maxOutput = 200000, signal, onChild } = {}) {
  return new Promise((resolve) => {
    if (signal && signal.aborted) {
      resolve({ ok: false, code: null, stdout: '', stderr: '', failure: 'cancelled' });
      return;
    }
    let child;
    try {
      child = spawn(program, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
      resolve({ ok: false, code: null, stdout: '', stderr: '', failure: String(error?.message ?? error) });
      return;
    }
    if (typeof onChild === 'function') {
      try { onChild(child); } catch { /* ignore */ }
    }
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timedOut = false;
    let cancelled = false;
    let forceTimer = null;
    const onAbort = () => {
      cancelled = true;
      terminate('cancelled');
    };
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (forceTimer !== null) clearTimeout(forceTimer);
      if (signal) signal.removeEventListener('abort', onAbort);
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
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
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
    child.on('close', (code, closeSignal) => finish({
      ok: code === 0 && !timedOut && !cancelled,
      code,
      stdout,
      stderr,
      failure: cancelled ? 'cancelled' : timedOut ? `timed out after ${timeoutMs} ms` : closeSignal ? `terminated (${closeSignal})` : undefined,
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
  const script = `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $key=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('${USER_SHELL_FOLDERS_SUBKEY}'); if ($null -eq $key) { exit 1 }; $value=$key.GetValue('${DOWNLOADS_KNOWN_FOLDER_GUID}'); if ($null -eq $value) { exit 1 }; [Environment]::ExpandEnvironmentVariables([string]$value)`;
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

/** Read Everything.exe's FileVersion (cached) even when the running process is still old. */
export async function readFileVersion(exePath, deps = {}) {
  if (typeof exePath !== 'string' || exePath === '') return null;
  const now = deps.now ?? Date.now;
  if (fileVersionCache && fileVersionCache.exePath === exePath && now() < fileVersionCache.expiresAt) {
    return fileVersionCache.value;
  }
  const env = deps.env ?? process.env;
  const run = deps.run ?? runCommand;
  const exists = deps.exists ?? existsSync;
  const psExe = systemTool(path.win32.join('WindowsPowerShell', 'v1.0', 'powershell.exe'), env, exists);
  if (!psExe) return null;
  const escaped = String(exePath).replace(/'/g, "''");
  const script = `[System.Diagnostics.FileVersionInfo]::GetVersionInfo('${escaped}').FileVersion`;
  let value = null;
  try {
    const result = await run(psExe, ['-NoProfile', '-NonInteractive', '-Command', script], { timeoutMs: 5000 });
    if (result.ok) value = firstLine(result.stdout);
  } catch {
    value = null;
  }
  fileVersionCache = { exePath, value, expiresAt: now() + FILE_VERSION_CACHE_TTL_MS };
  return value;
}

/** Installed Everything version: running version first, then the exe's file version (cached). */
export async function readInstalledEverythingVersion(status, deps = {}) {
  const running = status && typeof status.everythingVersion === 'string' && status.everythingVersion !== ''
    ? status.everythingVersion
    : null;
  if (!deps.preferFileVersion && running) return running;
  const file = await readFileVersion(status && status.exePath, deps);
  return file || running || null;
}

let busyAction = null;
let updateJob = null;
let updateJobSeq = 0;

/** Version of the Host plugin, kept in sync with package.json and SERVER_VERSION. */
export const PLUGIN_VERSION = '1.7.0';

function beginUpdateJob(action, channel = null) {
  const job = {
    id: ++updateJobSeq,
    action,
    channel,
    phase: 'checking',
    receivedBytes: 0,
    totalBytes: null,
    startedAt: Date.now(),
    cancelRequested: false,
    controller: typeof AbortController === 'function' ? new AbortController() : null,
    child: null,
  };
  updateJob = job;
  return job;
}

function finishUpdateJob(job) {
  if (updateJob === job) updateJob = null;
}

function setUpdatePhase(job, phase) {
  if (job && updateJob === job) job.phase = phase;
}

function setUpdateProgress(job, receivedBytes, totalBytes) {
  if (!job || updateJob !== job) return;
  job.receivedBytes = Number.isFinite(receivedBytes) ? receivedBytes : 0;
  job.totalBytes = Number.isFinite(totalBytes) && totalBytes > 0 ? totalBytes : null;
}

function publicUpdateJob(job) {
  if (!job) return null;
  return {
    id: job.id,
    action: job.action,
    channel: job.channel,
    phase: job.phase,
    receivedBytes: job.receivedBytes,
    totalBytes: job.totalBytes,
    startedAt: job.startedAt,
    cancelRequested: job.cancelRequested,
    canCancel: job.phase !== 'launching' && job.phase !== 'launched',
  };
}

/** Snapshot of the currently running update task, if any. */
export function getUpdateProgress() {
  return { ok: true, active: Boolean(updateJob), job: publicUpdateJob(updateJob) };
}

/** Request cancellation of the active update task. */
export function cancelActiveUpdate() {
  if (!updateJob) return { ok: false, code: 'no-active-update', message: 'No update is currently running.' };
  const job = updateJob;
  job.cancelRequested = true;
  try { job.controller?.abort(); } catch { /* ignore */ }
  if (job.child) {
    try { terminateProcessTree(job.child); } catch { /* ignore */ }
  }
  return { ok: true, cancelling: true, job: publicUpdateJob(job) };
}

function cancelledUpdateResult(status) {
  return { ok: false, code: 'cancelled', message: 'The update was cancelled.', status };
}

function presentStatus(snapshot) {
  return { ...snapshot, busy: busyAction };
}

async function probeStatus(options = {}) {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const exists = options.exists ?? existsSync;
  const run = options.run ?? runCommand;
  const locate = options.locateExe ?? locateExe;
  const resolveEs = options.esPathInfo
    ? options.esPathInfo
    : (typeof options.resolveEsPath === 'function'
      ? () => ({ path: options.resolveEsPath(), source: 'custom' })
      : () => esPathInfo(env, { exists }));
  const findWingetFn = options.findWinget ?? findWinget;
  const resolveDir = options.resolveDownloadDir ?? resolveDownloadDir;
  const exePath = locate({ env });
  const esInfo = resolveEs();
  const currentEsPath = esInfo.path;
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
    esSource: esInfo.source ?? 'bundled',
    managedEsPath: managedEsPath(env),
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
      files.push({ name: entry.name, size: info.size, mtimeMs: info.mtimeMs });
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
    if (result.failure === 'cancelled' || (runOptions.signal && runOptions.signal.aborted)) break;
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
export function evaluateDownloadResult({ outcome, newFiles = [], existingInstallers = [] } = {}) {
  const created = Array.isArray(newFiles) ? newFiles : [];
  if (outcome?.ok && created.length > 0) return { ok: true, message: 'Everything installer downloaded.' };
  if (outcome?.ok && Array.isArray(existingInstallers) && existingInstallers.length > 0) {
    return { ok: true, alreadyDownloaded: true, message: 'Everything installer is already in the download folder.' };
  }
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
    const previous = new Map((await listDownloadFiles(downloadDir)).map((file) => [file.name, file]));
    const result = await runWingetCompat(run, before.wingetPath, [
      ...WINGET_DOWNLOAD_BASE_ARGS, '--download-directory', downloadDir, '--accept-source-agreements',
    ], WINGET_DOWNLOAD_OPTIONAL_FLAGS, { timeoutMs: 180000 });
    const files = await listDownloadFiles(downloadDir);
    const newFiles = files.filter((file) => {
      const old = previous.get(file.name);
      return !old || old.size !== file.size || old.mtimeMs !== file.mtimeMs;
    });
    const existingInstallers = files.filter((file) => /^Everything.*\.(?:exe|msi)$/i.test(file.name));
    return { result, files, newFiles, existingInstallers };
  });
  if (outcome.code === 'busy') return outcome;
  const { result, files, newFiles, existingInstallers } = outcome;
  const verdict = evaluateDownloadResult({ outcome: result, newFiles, existingInstallers });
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

const WINGET_UPGRADE_BASE_ARGS = [
  'upgrade', '--id', 'voidtools.Everything', '--exact', '--source', 'winget',
  '--accept-package-agreements', '--accept-source-agreements',
];

/** Download a release, verifying its SHA-256 when the source provides one. */
async function downloadReleaseBuffer(release, { fetchImpl, timeoutMs = UPDATE_DOWNLOAD_TIMEOUT_MS, maxBytes, proxies = [], signal, onProgress } = {}) {
  const candidates = [];
  if (release.url) {
    for (const prefix of proxies) candidates.push({ url: proxyUrl(prefix, release.url), headers: {} });
  }
  if (release.apiUrl) candidates.push({ url: release.apiUrl, headers: { accept: 'application/octet-stream' } });
  if (release.url) candidates.push({ url: release.url, headers: {} });
  let lastError = null;
  for (const candidate of candidates) {
    try {
      if (signal && signal.aborted) { const cancelled = new Error('The update was cancelled.'); cancelled.code = 'cancelled'; throw cancelled; }
      const buffer = await downloadBuffer(candidate.url, { fetchImpl, headers: candidate.headers, timeoutMs, maxBytes, signal, onProgress });
      if (release.sha256) {
        const actual = sha256Hex(buffer);
        if (actual !== release.sha256) {
          const error = new Error(`SHA-256 mismatch for ${release.assetName ?? release.fileName ?? release.url}: expected ${release.sha256}, got ${actual}.`);
          error.code = 'update-checksum';
          throw error;
        }
      }
      return buffer;
    } catch (error) {
      lastError = error;
      if (error && (error.code === 'update-checksum' || error.code === 'cancelled')) throw error;
    }
  }
  const error = new Error(lastError ? String(lastError.message ?? lastError) : 'No download URL is available for this release.');
  error.code = 'update-download';
  throw error;
}

async function fileMatchesSha256(filePath, expected) {
  try {
    const data = await readFile(filePath);
    return sha256Hex(data) === expected;
  } catch {
    return false;
  }
}

async function writeFileAtomic(target, data) {
  await mkdir(path.dirname(target), { recursive: true });
  const temp = `${target}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  try {
    await writeFile(temp, data);
    await rename(temp, target);
  } catch (error) {
    await rm(temp, { force: true }).catch(() => {});
    throw error;
  }
}

function failureFrom(error, fallbackCode) {
  const code = error && typeof error.code === 'string' && ['update-checksum', 'update-download', 'unsupported-arch'].includes(error.code)
    ? error.code
    : fallbackCode;
  return { ok: false, code, message: String(error?.message ?? error) };
}

/** Check official release channels and report available es.exe / Everything updates. */
export async function checkUpdates(options = {}) {
  const statusFn = options.status ?? getStatus;
  const status = await statusFn({ fresh: true });
  const refresh = options.refresh === true;
  if (refresh) fileVersionCache = null;
  const [esResult, catalogResult, currentResult, pluginResult] = await Promise.allSettled([
    getLatestEsRelease({ refresh, fetchImpl: options.fetchImpl, arch: options.arch, now: options.now, env: options.env, proxies: options.proxies }),
    getEverythingCatalog({ refresh, fetchImpl: options.fetchImpl, arch: options.arch, now: options.now }),
    readInstalledEverythingVersion(status, { run: options.run, env: options.env, exists: options.exists, now: options.now, preferFileVersion: Boolean(status && status.exePath) }),
    getLatestPluginRelease({ refresh, fetchImpl: options.fetchImpl, now: options.now, env: options.env, proxies: options.proxies }),
  ]);
  const errors = [];
  const es = {
    currentVersion: status.esVersion ?? null,
    latestVersion: null,
    updateAvailable: false,
    source: status.esSource ?? null,
    assetName: null,
    size: null,
    error: null,
  };
  if (esResult.status === 'fulfilled') {
    const latest = esResult.value;
    es.latestVersion = latest.version;
    es.assetName = latest.assetName;
    es.size = latest.size;
    es.updateAvailable = Boolean(latest.version && (!es.currentVersion || compareVersions(latest.version, es.currentVersion) > 0));
  } else {
    es.error = String(esResult.reason?.message ?? esResult.reason);
    errors.push('es: ' + es.error);
  }
  const currentVersion = currentResult.status === 'fulfilled'
    ? currentResult.value
    : (status.everythingVersion ?? null);
  const everything = { currentVersion: currentVersion ?? null, stable: null, beta: null, error: null };
  if (catalogResult.status === 'fulfilled') {
    for (const channel of ['stable', 'beta']) {
      const release = catalogResult.value?.[channel];
      if (!release) continue;
      everything[channel] = {
        version: release.version,
        fileName: release.fileName,
        url: release.url,
        sha256: release.sha256 ?? null,
        updateAvailable: Boolean(release.version && (!everything.currentVersion || compareVersions(release.version, everything.currentVersion) > 0)),
        currentNewer: Boolean(everything.currentVersion && release.version && compareVersions(release.version, everything.currentVersion) < 0),
      };
    }
  } else {
    everything.error = String(catalogResult.reason?.message ?? catalogResult.reason);
    errors.push('everything: ' + everything.error);
  }
  const plugin = {
    currentVersion: PLUGIN_VERSION,
    latestVersion: null,
    updateAvailable: false,
    releaseUrl: null,
    error: null,
  };
  if (pluginResult.status === 'fulfilled') {
    const latest = pluginResult.value;
    plugin.latestVersion = latest.version;
    plugin.releaseUrl = latest.releaseUrl;
    plugin.updateAvailable = Boolean(latest.version && compareVersions(latest.version, PLUGIN_VERSION) > 0);
  } else {
    plugin.error = String(pluginResult.reason?.message ?? pluginResult.reason);
    errors.push('plugin: ' + plugin.error);
  }
  const now = options.now ?? Date.now;
  return { ok: true, checkedAt: new Date(now()).toISOString(), es, everything, plugin, errors };
}

/** Download, verify and install a newer official es.exe into the managed app-data location. */
export async function updateEs(deps = {}) {
  const platform = deps.platform ?? process.platform;
  const statusFn = deps.status ?? getStatus;
  const status = await statusFn({ fresh: true });
  if (platform !== 'win32') {
    return { ok: false, code: 'unsupported', message: 'es.exe can only be updated on Windows.', status };
  }
  if (status.esSource === 'env') {
    return { ok: false, code: 'env-override', message: 'EVERYTHING_ES_PATH is set; the managed es.exe update would not be used.', status };
  }
  const managed = deps.managedPath ?? managedEsPath(deps.env ?? process.env);
  if (!managed) {
    return { ok: false, code: 'unsupported', message: 'No local app-data directory is available for es.exe updates.', status };
  }
  const proxies = normalizeGhProxies(deps.env ?? process.env);
  return withBusy('update-es', async () => {
    const job = beginUpdateJob('update-es');
    const signal = job.controller ? job.controller.signal : undefined;
    const tempPath = `${managed}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const freshStatus = async () => { try { return await statusFn({ fresh: true }); } catch { return status; } };
    try {
      let latest;
      try {
        latest = await getLatestEsRelease({ refresh: deps.refresh === true, fetchImpl: deps.fetchImpl, arch: deps.arch, proxies });
      } catch (error) {
        return { ...failureFrom(error, 'release-unavailable'), status };
      }
      if (signal && signal.aborted) return cancelledUpdateResult(status);
      if (status.esVersion && compareVersions(latest.version, status.esVersion) <= 0) {
        return { ok: true, alreadyLatest: true, version: status.esVersion, status };
      }
      setUpdatePhase(job, 'downloading');
      const archive = await downloadReleaseBuffer(latest, {
        fetchImpl: deps.fetchImpl, timeoutMs: UPDATE_DOWNLOAD_TIMEOUT_MS, maxBytes: ES_ARCHIVE_MAX_BYTES, proxies, signal,
        onProgress: (received, total) => setUpdateProgress(job, received, total),
      });
      if (signal && signal.aborted) return cancelledUpdateResult(status);
      setUpdatePhase(job, 'verifying');
      let executable;
      try {
        executable = extractZipEntry(archive, 'es.exe');
      } catch (error) {
        return { ok: false, code: 'update-es-failed', message: 'Could not extract es.exe from the release archive: ' + String(error?.message ?? error), status };
      }
      if (executable.length < 1024 || executable[0] !== 0x4d || executable[1] !== 0x5a) {
        return { ok: false, code: 'update-es-failed', message: 'The downloaded es.exe is not a valid Windows executable.', status };
      }
      await mkdir(path.dirname(managed), { recursive: true });
      await writeFile(tempPath, executable);
      const versionResult = await (deps.run ?? runCommand)(tempPath, ['-version'], { timeoutMs: 8000, signal });
      if (signal && signal.aborted) {
        await rm(tempPath, { force: true }).catch(() => {});
        return cancelledUpdateResult(status);
      }
      const reported = versionResult.ok ? firstLine(versionResult.stdout) : null;
      if (!reported || compareVersions(reported, latest.version) !== 0) {
        await rm(tempPath, { force: true }).catch(() => {});
        return {
          ok: false, code: 'update-es-failed',
          message: `The downloaded es.exe reported ${reported ?? 'no version'}, expected ${latest.version}.`, status,
        };
      }
      setUpdatePhase(job, 'installing');
      if (signal && signal.aborted) {
        await rm(tempPath, { force: true }).catch(() => {});
        return cancelledUpdateResult(status);
      }
      await rename(tempPath, managed);
      fileVersionCache = null;
      const after = await freshStatus();
      return { ok: true, version: latest.version, path: managed, status: after };
    } catch (error) {
      await rm(tempPath, { force: true }).catch(() => {});
      const after = await freshStatus();
      if ((signal && signal.aborted) || (error && error.code === 'cancelled')) return cancelledUpdateResult(after);
      const failure = failureFrom(error, 'update-es-failed');
      return { ...failure, status: after };
    } finally {
      finishUpdateJob(job);
    }
  });
}

/** Remove the managed es.exe so both Host and MCP fall back to the bundled copy. */
export async function resetEs(deps = {}) {
  const platform = deps.platform ?? process.platform;
  const statusFn = deps.status ?? getStatus;
  if (platform !== 'win32') {
    return { ok: false, code: 'unsupported', message: 'es.exe can only be reset on Windows.', status: await statusFn({ fresh: true }) };
  }
  const managed = deps.managedPath ?? managedEsPath(deps.env ?? process.env);
  return withBusy('reset-es', async () => {
    if (managed) await rm(managed, { force: true });
    return { ok: true, status: await statusFn({ fresh: true }) };
  });
}

/** Update Everything to the latest stable (winget first, installer fallback) or beta installer. */
export async function updateEverything(deps = {}) {
  const platform = deps.platform ?? process.platform;
  const statusFn = deps.status ?? getStatus;
  let status = await statusFn({ fresh: true });
  const channel = deps.channel === 'stable' || deps.channel === 'beta' ? deps.channel : null;
  if (!channel) return { ok: false, code: 'invalid-channel', message: 'channel must be stable or beta.', status };
  if (platform !== 'win32') {
    return { ok: false, code: 'unsupported', message: 'Everything can only be updated on Windows.', status };
  }
  return withBusy('update-everything', async () => {
    const job = beginUpdateJob('update-everything', channel);
    const signal = job.controller ? job.controller.signal : undefined;
    const freshStatus = async () => { try { return await statusFn({ fresh: true }); } catch { return status; } };
    let wingetOutput = '';
    let wingetExitCode = null;
    try {
      let catalog;
      try {
        catalog = await getEverythingCatalog({ refresh: deps.refresh === true, fetchImpl: deps.fetchImpl, arch: deps.arch });
      } catch (error) {
        return { ...failureFrom(error, 'release-unavailable'), status };
      }
      if (signal && signal.aborted) return cancelledUpdateResult(status);
      const target = catalog?.[channel];
      if (!target) {
        return { ok: false, code: 'release-unavailable', message: `No ${channel} installer is available for this architecture.`, status };
      }
      const current = await readInstalledEverythingVersion(status, { run: deps.run, env: deps.env, exists: deps.exists });
      if (current) {
        const comparison = compareVersions(target.version, current);
        if (comparison === 0) {
          return { ok: true, alreadyLatest: true, version: current, channel, status };
        }
        if (comparison < 0 && deps.allowDowngrade !== true) {
          return { ok: true, alreadyLatest: true, currentNewer: true, version: current, channel, status };
        }
      }
      const downgrade = Boolean(current && compareVersions(target.version, current) < 0);
      if (channel === 'stable' && !downgrade && deps.method !== 'installer' && status.wingetPath) {
        setUpdatePhase(job, 'winget');
        const outcome = await runWingetCompat(
          deps.run ?? runCommand, status.wingetPath, WINGET_UPGRADE_BASE_ARGS, WINGET_INSTALL_OPTIONAL_FLAGS,
          { timeoutMs: 300000, signal, onChild: (child) => { job.child = child; } },
        );
        job.child = null;
        if ((signal && signal.aborted) || outcome.failure === 'cancelled') return cancelledUpdateResult(status);
        wingetOutput = cleanOutput(`${outcome.stdout ?? ''}\n${outcome.stderr ?? ''}`).slice(-3000);
        wingetExitCode = outcome.code ?? null;
        if (outcome.ok) {
          fileVersionCache = null;
          const after = await freshStatus();
          const installed = await readInstalledEverythingVersion(after, { run: deps.run, env: deps.env, exists: deps.exists, preferFileVersion: true });
          if (installed && compareVersions(installed, target.version) >= 0) {
            return {
              ok: true, method: 'winget', version: installed, channel, status: after,
              output: wingetOutput, exitCode: wingetExitCode,
            };
          }
          status = after;
        }
      }
      if (signal && signal.aborted) return cancelledUpdateResult(status);
      if (!target.sha256) {
        return {
          ok: false, code: 'update-checksum',
          message: 'The official SHA-256 checksum for this installer is unavailable; refusing to launch it.',
          status, output: wingetOutput, exitCode: wingetExitCode,
        };
      }
      const downloadDir = deps.downloadDir ?? await resolveDownloadDir({ env: deps.env, platform, run: deps.run ?? runCommand, exists: deps.exists });
      const updateDir = path.join(downloadDir, 'Updates');
      const targetPath = path.join(updateDir, target.fileName);
      if (!(await fileMatchesSha256(targetPath, target.sha256))) {
        setUpdatePhase(job, 'downloading');
        let buffer;
        try {
          buffer = await downloadBuffer(target.url, {
            fetchImpl: deps.fetchImpl, timeoutMs: UPDATE_DOWNLOAD_TIMEOUT_MS, maxBytes: EVERYTHING_INSTALLER_MAX_BYTES, signal,
            onProgress: (received, total) => setUpdateProgress(job, received, total),
          });
        } catch (error) {
          if ((signal && signal.aborted) || (error && error.code === 'cancelled')) return cancelledUpdateResult(await freshStatus());
          return { ...failureFrom(error, 'update-download'), status, output: wingetOutput, exitCode: wingetExitCode };
        }
        if (signal && signal.aborted) return cancelledUpdateResult(status);
        const actual = sha256Hex(buffer);
        if (actual !== target.sha256) {
          return {
            ok: false, code: 'update-checksum',
            message: `SHA-256 mismatch for ${target.fileName}: expected ${target.sha256}, got ${actual}.`,
            status, output: wingetOutput, exitCode: wingetExitCode,
          };
        }
        setUpdatePhase(job, 'verifying');
        await writeFileAtomic(targetPath, buffer);
      }
      if (signal && signal.aborted) return cancelledUpdateResult(status);
      setUpdatePhase(job, 'launching');
      const launch = deps.launch ?? launchDetached;
      const launched = await launch(targetPath);
      if (!launched || !launched.ok) {
        return {
          ok: false, code: 'update-everything-failed',
          message: `Could not start the installer: ${launched?.message ?? 'unknown error'}`,
          status, output: wingetOutput, exitCode: wingetExitCode,
        };
      }
      setUpdatePhase(job, 'launched');
      const after = await freshStatus();
      return {
        ok: true, launched: true, method: 'installer', version: target.version, channel, downgraded: downgrade,
        path: targetPath, downloadDir: updateDir, status: after,
      };
    } catch (error) {
      if ((signal && signal.aborted) || (error && error.code === 'cancelled')) return cancelledUpdateResult(await freshStatus());
      return { ...failureFrom(error, 'update-everything-failed'), status, output: wingetOutput, exitCode: wingetExitCode };
    } finally {
      finishUpdateJob(job);
    }
  });
}
export async function handleAction(action, payload = {}, options = {}) {
  if (action === 'status') return getStatus();
  if (action === 'install') return installEverything();
  if (action === 'download') return downloadEverything();
  if (action === 'start') return startEverything();
  if (action === 'updates') return checkUpdates({ refresh: options.local === true && payload?.refresh === true });
  if (action === 'update-progress') return getUpdateProgress();
  if (action === 'cancel-update') return cancelActiveUpdate();
  if (action === 'update-es') return updateEs();
  if (action === 'reset-es') return resetEs();
  if (action === 'update-everything') return updateEverything({ channel: payload?.channel, allowDowngrade: payload?.allowDowngrade === true });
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
      const local = isLocalRequest(req);
      if (action !== 'status' && action !== 'updates' && action !== 'update-progress' && !local) {
        send(403, { ok: false, code: 'local-only', message: 'This action is only available from the local machine.' });
        return;
      }
      let result = await handleAction(action, payload, { local });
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
