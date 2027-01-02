/** Host half of the Everything bundle: a small local HTTP action bridge for the Client UI. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROUTE_PATH = '/everything-mcp/actions';
const ES_PATH = process.env.EVERYTHING_ES_PATH || path.join(HERE, 'server', 'bin', 'es.exe');
const DOWNLOAD_DIR = path.join(os.homedir(), 'Downloads', 'Everything');
const WEBSITE_URL = 'https://www.voidtools.com/';
const DOWNLOAD_URL = 'https://www.voidtools.com/downloads/';
const EXE_CANDIDATES = [
  process.env.EVERYTHING_EXE_PATH,
  'C:\\Program Files\\Everything\\Everything.exe',
  'C:\\Program Files (x86)\\Everything\\Everything.exe',
].filter(Boolean);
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

export function locateExe({ candidates = EXE_CANDIDATES, pathEnv = process.env.PATH || process.env.Path || '' } = {}) {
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

function runCommand(program, args, { timeoutMs = 30000 } = {}) {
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
    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill(); } catch { /* already gone */ }
    }, timeoutMs);
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    if (child.stdout) {
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => {
        stdout = (stdout + chunk).slice(-200000);
      });
    }
    if (child.stderr) {
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (chunk) => {
        stderr = (stderr + chunk).slice(-200000);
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
  const where = await runCommand('where.exe', ['winget'], { timeoutMs: 8000 });
  if (where.ok) {
    const found = firstLine(where.stdout);
    if (found) return found;
  }
  const alias = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'winget.exe');
  return existsSync(alias) ? alias : null;
}

export async function getStatus() {
  const exePath = locateExe();
  const esExists = existsSync(ES_PATH);
  let esVersion = null;
  let esError = null;
  let everythingVersion = null;
  let running = false;
  if (esExists) {
    const version = await runCommand(ES_PATH, ['-version'], { timeoutMs: 8000 });
    if (version.ok) esVersion = firstLine(version.stdout);
    const current = await runCommand(ES_PATH, ['-get-everything-version'], { timeoutMs: 8000 });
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
    esPath: ES_PATH,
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
  return withBusy('install', async () => {
    const result = await runCommand(before.wingetPath, [
      'install', '--id', 'voidtools.Everything', '--exact', '--source', 'winget',
      '--accept-package-agreements', '--accept-source-agreements', '--silent', '--disable-interactivity',
    ], { timeoutMs: 300000 });
    const after = await getStatus();
    const output = cleanOutput(`${result.stdout}\n${result.stderr}`).slice(-4000);
    const ok = result.ok || after.installed;
    return {
      ok,
      code: ok ? undefined : 'winget-failed',
      message: ok ? 'Everything installation finished.' : `winget install failed${result.failure ? `: ${result.failure}` : ` (exit ${result.code})`}.`,
      exitCode: result.code,
      output,
      status: after,
    };
  });
}

async function downloadEverything() {
  if (process.platform !== 'win32') {
    return { ok: false, code: 'unsupported', message: 'Everything can only be downloaded on Windows.', status: await getStatus() };
  }
  const before = await getStatus();
  if (!before.wingetPath) {
    return { ok: false, code: 'winget-missing', message: 'winget was not found on this machine. Use the official download page instead.', status: before };
  }
  return withBusy('download', async () => {
    await mkdir(DOWNLOAD_DIR, { recursive: true });
    const previous = new Map((await listDownloadFiles()).map((file) => [file.name, file.size]));
    const result = await runCommand(before.wingetPath, [
      'download', '--id', 'voidtools.Everything', '--exact', '--source', 'winget',
      '--download-directory', DOWNLOAD_DIR, '--accept-source-agreements', '--disable-interactivity',
    ], { timeoutMs: 180000 });
    const files = await listDownloadFiles();
    const newFiles = files.filter((file) => !previous.has(file.name) || previous.get(file.name) !== file.size);
    const output = cleanOutput(`${result.stdout}\n${result.stderr}`).slice(-3000);
    const ok = result.ok && files.length > 0;
    return {
      ok,
      code: ok ? undefined : 'winget-failed',
      message: ok ? 'Everything installer downloaded.' : `winget download failed${result.failure ? `: ${result.failure}` : ` (exit ${result.code})`}.`,
      exitCode: result.code,
      output,
      downloadDir: DOWNLOAD_DIR,
      files: newFiles.length > 0 ? newFiles : files,
      status: await getStatus(),
    };
  });
}

async function startEverything() {
  const exe = locateExe();
  if (!exe) {
    return { ok: false, code: 'not-installed', message: 'Everything is not installed.', status: await getStatus() };
  }
  try {
    const child = spawn(exe, [], { detached: true, stdio: 'ignore', windowsHide: false });
    child.on('error', () => {});
    child.unref();
  } catch (error) {
    return { ok: false, code: 'spawn-failed', message: `Could not start Everything: ${error?.message ?? error}`, status: await getStatus() };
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
    const send = (statusCode, payload) => {
      if (res.writableEnded) return;
      const body = JSON.stringify(payload);
      res.writeHead(statusCode, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'content-length': Buffer.byteLength(body),
      });
      res.end(body);
    };
    if (req.method !== 'POST') {
      send(405, { ok: false, code: 'method-not-allowed', message: 'POST required.' });
      return;
    }
    try {
      const origin = req.headers.origin;
      const host = req.headers.host;
      if (!origin || !host) {
        send(403, { ok: false, code: 'forbidden', message: 'Missing origin.' });
        return;
      }
      let originUrl;
      try { originUrl = new URL(origin); } catch {
        send(403, { ok: false, code: 'forbidden', message: 'Invalid origin.' });
        return;
      }
      if (originUrl.host.toLowerCase() !== String(host).toLowerCase()) {
        send(403, { ok: false, code: 'forbidden', message: 'Cross-origin requests are not allowed.' });
        return;
      }
      const contentType = String(req.headers['content-type'] || '').toLowerCase();
      if (!contentType.startsWith('application/json')) {
        send(415, { ok: false, code: 'unsupported-media-type', message: 'Use application/json.' });
        return;
      }
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (Buffer.byteLength(body, 'utf8') > 16384) {
          send(413, { ok: false, code: 'payload-too-large', message: 'Request body is too large.' });
          return;
        }
      }
      let payload;
      try { payload = JSON.parse(body); } catch {
        send(400, { ok: false, code: 'invalid-json', message: 'Request body is not valid JSON.' });
        return;
      }
      const action = payload && typeof payload === 'object' ? payload.action : undefined;
      if (!ACTIONS.has(action)) {
        send(400, { ok: false, code: 'invalid-action', message: 'Unknown action.' });
        return;
      }
      if (action !== 'status' && !isLoopbackAddress(req.socket.remoteAddress)) {
        send(403, { ok: false, code: 'local-only', message: 'This action is only available from the local machine.' });
        return;
      }
      const result = await handleAction(action);
      send(200, result);
    } catch (error) {
      send(500, { ok: false, code: 'internal', message: String(error?.message ?? error) });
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
