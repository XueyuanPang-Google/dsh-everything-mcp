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
  return process.env.EVERYTHING_ES_PATH || BUNDLED_ES_PATH;
}
const DOWNLOAD_DIR = path.join(os.homedir(), 'Downloads', 'Everything');
const WEBSITE_URL = 'https://www.voidtools.com/';
const DOWNLOAD_URL = 'https://www.voidtools.com/downloads/';
function exeCandidates() {
  return [
    process.env.EVERYTHING_EXE_PATH,
    'C:\\Program Files\\Everything\\Everything.exe',
    'C:\\Program Files (x86)\\Everything\\Everything.exe',
  ].filter(Boolean);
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

export function locateExe({ candidates = exeCandidates(), pathEnv = process.env.PATH || process.env.Path || '' } = {}) {
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) return candidate;
  }
  for (const rawDir of pathEnv.split(path.delimiter)) {
    const dir = rawDir.trim().replace(/^"(.*)"$/, '$1');
    if (dir === '') continue;
    const candidate = path.join(dir, 'Everything.exe');
    if (existsSync(candidate)) return candidate;
  }
  return null;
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
    try {
      const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      killer.on('error', () => {});
      killer.unref();
    } catch { /* fall back to child.kill below */ }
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

async function findWinget() {
  const whereExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'where.exe');
  const where = await runCommand(existsSync(whereExe) ? whereExe : 'where.exe', ['winget'], { timeoutMs: 8000 });
  if (where.ok) {
    const found = firstLine(where.stdout);
    if (found) return found;
  }
  if (!process.env.LOCALAPPDATA) return null;
  const alias = path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'winget.exe');
  return existsSync(alias) ? alias : null;
}

export async function getStatus() {
  const exePath = locateExe();
  const currentEsPath = esPath();
  const esExists = existsSync(currentEsPath);
  let esVersion = null;
  let esError = null;
  let everythingVersion = null;
  let running = false;
  if (esExists) {
    const version = await runCommand(currentEsPath, ['-version'], { timeoutMs: 8000 });
    if (version.ok) esVersion = firstLine(version.stdout);
    const current = await runCommand(currentEsPath, ['-get-everything-version'], { timeoutMs: 8000 });
    const value = firstLine(current.stdout);
    if (current.ok && value) {
      running = true;
      everythingVersion = value;
    } else {
      esError = firstLine(current.stderr) || current.failure || `es.exe exit ${current.code}`;
    }
  }
  const winget = process.platform === 'win32' ? await findWinget() : null;
  return {
    platform: process.platform,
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
    downloadDir: DOWNLOAD_DIR,
    websiteUrl: WEBSITE_URL,
    downloadUrl: DOWNLOAD_URL,
    busy: busyAction,
  };
}

let busyAction = null;

async function withBusy(name, operation) {
  if (busyAction !== null) {
    return { ok: false, code: 'busy', message: `Another Everything operation is still running: ${busyAction}.`, status: await getStatus() };
  }
  busyAction = name;
  try {
    return await operation();
  } finally {
    busyAction = null;
  }
}

async function listDownloadFiles() {
  try {
    const entries = await readdir(DOWNLOAD_DIR, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const info = await stat(path.join(DOWNLOAD_DIR, entry.name));
      files.push({ name: entry.name, size: info.size });
    }
    return files;
  } catch {
    return [];
  }
}

async function installEverything() {
  if (process.platform !== 'win32') {
    return { ok: false, code: 'unsupported', message: 'Everything can only be installed on Windows.', status: await getStatus() };
  }
  const before = await getStatus();
  if (before.installed) {
    return { ok: true, alreadyInstalled: true, message: 'Everything is already installed.', status: before };
  }
  if (!before.wingetPath) {
    return { ok: false, code: 'winget-missing', message: 'winget was not found on this machine. Use the official download page instead.', status: before };
  }
  const outcome = await withBusy('install', async () => {
    const result = await runCommand(before.wingetPath, [
      'install', '--id', 'voidtools.Everything', '--exact', '--source', 'winget',
      '--accept-package-agreements', '--accept-source-agreements', '--silent', '--disable-interactivity',
    ], { timeoutMs: 300000 });
    return {
      ok: result.ok,
      exitCode: result.code,
      failure: result.failure,
      output: cleanOutput(`${result.stdout}\n${result.stderr}`).slice(-4000),
    };
  });
  if (outcome.code === 'busy') return outcome;
  const after = await getStatus();
  const ok = outcome.ok || after.installed;
  return {
    ok,
    code: ok ? undefined : 'winget-failed',
    message: ok ? 'Everything installation finished.' : `winget install failed${outcome.failure ? `: ${outcome.failure}` : ` (exit ${outcome.exitCode})`}.`,
    exitCode: outcome.exitCode,
    output: outcome.output,
    status: after,
  };
}

async function downloadEverything() {
  if (process.platform !== 'win32') {
    return { ok: false, code: 'unsupported', message: 'Everything can only be downloaded on Windows.', status: await getStatus() };
  }
  const before = await getStatus();
  if (!before.wingetPath) {
    return { ok: false, code: 'winget-missing', message: 'winget was not found on this machine. Use the official download page instead.', status: before };
  }
  const outcome = await withBusy('download', async () => {
    await mkdir(DOWNLOAD_DIR, { recursive: true });
    const previous = new Map((await listDownloadFiles()).map((file) => [file.name, file.size]));
    const result = await runCommand(before.wingetPath, [
      'download', '--id', 'voidtools.Everything', '--exact', '--source', 'winget',
      '--download-directory', DOWNLOAD_DIR, '--accept-source-agreements', '--disable-interactivity',
    ], { timeoutMs: 180000 });
    const files = await listDownloadFiles();
    const newFiles = files.filter((file) => !previous.has(file.name) || previous.get(file.name) !== file.size);
    return {
      ok: result.ok,
      exitCode: result.code,
      failure: result.failure,
      output: cleanOutput(`${result.stdout}\n${result.stderr}`).slice(-3000),
      files,
      newFiles,
    };
  });
  if (outcome.code === 'busy') return outcome;
  const files = outcome.files ?? [];
  const ok = outcome.ok && files.length > 0;
  return {
    ok,
    code: ok ? undefined : 'winget-failed',
    message: ok ? 'Everything installer downloaded.' : `winget download failed${outcome.failure ? `: ${outcome.failure}` : ` (exit ${outcome.exitCode})`}.`,
    exitCode: outcome.exitCode,
    output: outcome.output,
    downloadDir: DOWNLOAD_DIR,
    files: (outcome.newFiles?.length ?? 0) > 0 ? outcome.newFiles : files,
    status: await getStatus(),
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
    let status = await getStatus();
    for (let i = 0; i < 8 && !status.running; i += 1) {
      await delay(500);
      status = await getStatus();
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
