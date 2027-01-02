/** Official release discovery and verified downloads for Everything and es.exe. */
import { createHash } from 'node:crypto';
import { compareVersions } from './versions.mjs';

export const ES_LATEST_URL = 'https://api.github.com/repos/voidtools/ES/releases/latest';
export const EVERYTHING_DOWNLOADS_URL = 'https://www.voidtools.com/downloads/';
const USER_AGENT = 'dsh-everything-mcp/1.5.0';
const DEFAULT_TIMEOUT_MS = 20000;
const UPDATE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MIN_FORCE_REFRESH_MS = 15 * 1000;
const ES_MAX_BYTES = 5 * 1024 * 1024;
const EVERYTHING_MAX_BYTES = 120 * 1024 * 1024;

const caches = { es: null, everything: null };
const inflight = { es: null, everything: null };

/** Forget cached release metadata (used by tests and after an explicit refresh). */
export function resetUpdateCaches() {
  caches.es = null;
  caches.everything = null;
  inflight.es = null;
  inflight.everything = null;
}

/** Map Node's process.arch to the naming used by voidtools release assets. */
export function releaseArch(arch = process.arch) {
  if (arch === 'x64') return 'x64';
  if (arch === 'arm64') return 'ARM64';
  if (arch === 'ia32') return 'x86';
  return null;
}

export function sha256Hex(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function timeoutError(url, timeoutMs) {
  return new Error(`Request timed out after ${timeoutMs} ms: ${url}`);
}

async function request(url, { fetchImpl = globalThis.fetch, headers = {}, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('This Node runtime does not provide fetch.');
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetchImpl(url, {
      headers: { 'user-agent': USER_AGENT, ...headers },
      redirect: 'follow',
      signal: controller ? controller.signal : undefined,
    });
  } catch (error) {
    if (error && error.name === 'AbortError') throw timeoutError(url, timeoutMs);
    throw error;
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

async function readBuffer(response, url, maxBytes) {
  if (response && response.ok === false) {
    throw new Error(`HTTP ${response.status ?? 'error'} while fetching ${url}.`);
  }
  const declared = Number(response?.headers?.get?.('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error(`Response from ${url} is larger than the ${maxBytes}-byte limit.`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > maxBytes) {
    throw new Error(`Response from ${url} is larger than the ${maxBytes}-byte limit.`);
  }
  return buffer;
}

/** Download a URL into memory with a hard byte cap and timeout. */
export async function downloadBuffer(url, {
  fetchImpl = globalThis.fetch,
  headers = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxBytes = EVERYTHING_MAX_BYTES,
} = {}) {
  const response = await request(url, { fetchImpl, headers, timeoutMs });
  return readBuffer(response, url, maxBytes);
}

async function downloadText(url, options = {}) {
  const buffer = await downloadBuffer(url, { maxBytes: 2 * 1024 * 1024, ...options });
  return buffer.toString('utf8');
}

function digestToSha256(digest) {
  if (typeof digest !== 'string') return null;
  const match = /^sha256:([0-9a-f]{64})$/i.exec(digest.trim());
  return match ? match[1].toLowerCase() : null;
}

/** Parse the GitHub release JSON for voidtools/ES into the asset matching this CPU. */
export function parseEsRelease(release, arch = process.arch) {
  const version = String(release?.tag_name ?? '').trim().replace(/^v/i, '');
  if (version === '') throw new Error('The ES release does not declare a tag.');
  const suffix = releaseArch(arch);
  if (!suffix) {
    const error = new Error(`No es.exe release asset is published for architecture '${arch}'.`);
    error.code = 'unsupported-arch';
    throw error;
  }
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const wanted = `ES-${version}.${suffix}.zip`;
  const asset = assets.find((entry) => String(entry?.name ?? '').toLowerCase() === wanted.toLowerCase());
  if (!asset) throw new Error(`Release ${version} has no ${suffix} es.exe archive.`);
  return {
    version,
    assetName: asset.name,
    size: Number.isFinite(asset.size) ? asset.size : null,
    apiUrl: typeof asset.url === 'string' ? asset.url : null,
    url: typeof asset.browser_download_url === 'string' ? asset.browser_download_url : null,
    sha256: digestToSha256(asset.digest),
  };
}

async function fetchLatestEsReleaseUncached({ fetchImpl, arch, timeoutMs } = {}) {
  const response = await request(ES_LATEST_URL, {
    fetchImpl, timeoutMs,
    headers: { accept: 'application/vnd.github+json' },
  });
  if (response && response.ok === false) {
    throw new Error(`GitHub API returned HTTP ${response.status ?? 'error'}.`);
  }
  const release = await response.json();
  return parseEsRelease(release, arch);
}

/** Latest official ES release, cached for six hours and shared across concurrent callers. */
export async function getLatestEsRelease({ refresh = false, fetchImpl, arch = process.arch, timeoutMs = DEFAULT_TIMEOUT_MS, now = Date.now } = {}) {
  const current = caches.es;
  const fresh = current && current.arch === arch && now() < current.expiresAt;
  const recentlyForced = current && current.arch === arch && now() - current.refreshedAt < MIN_FORCE_REFRESH_MS;
  if (current && current.arch === arch && (refresh ? recentlyForced : fresh)) return current.value;
  if (inflight.es) return inflight.es;
  const pending = (async () => {
    const value = await fetchLatestEsReleaseUncached({ fetchImpl, arch, timeoutMs });
    caches.es = { arch, value, refreshedAt: now(), expiresAt: now() + UPDATE_CACHE_TTL_MS };
    return value;
  })();
  inflight.es = pending;
  try { return await pending; } finally { if (inflight.es === pending) inflight.es = null; }
}

/**
 * Extract stable (1.4.x) and beta (1.5.x) installer links from the official
 * downloads page. Links look like Everything-1.4.1.1032.x64-Setup.exe.
 */
export function parseEverythingDownloads(html, arch = process.arch) {
  const platform = releaseArch(arch);
  if (!platform) {
    const error = new Error(`No Everything installer is published for architecture '${arch}'.`);
    error.code = 'unsupported-arch';
    throw error;
  }
  const pattern = /Everything-([0-9][^-"<>\/]*?)\.(x64|x86|ARM64|ARM)(?:\.en-US)?(?:-(Setup\.exe|Setup\.msi)|\.(zip))/g;
  const versions = new Map();
  for (const match of String(html ?? '').matchAll(pattern)) {
    const version = match[1];
    const assetArch = match[2];
    const kind = match[3] ? (match[3].toLowerCase().endsWith('.exe') ? 'exe' : 'msi') : 'zip';
    if (assetArch !== platform) continue;
    if (kind === 'zip') continue;
    const fileName = match[0];
    let entry = versions.get(version);
    if (!entry) {
      entry = { version, channel: /[ab]$/i.test(version) ? 'beta' : 'stable', assets: [] };
      versions.set(version, entry);
    }
    entry.assets.push({
      kind,
      fileName,
      url: new URL('/' + fileName, 'https://www.voidtools.com').href,
    });
  }
  const choose = (channel) => {
    let best = null;
    for (const entry of versions.values()) {
      if (entry.channel !== channel) continue;
      if (!best || compareVersions(entry.version, best.version) > 0) best = entry;
    }
    if (!best) return null;
    const exeAssets = best.assets.filter((item) => item.kind === 'exe');
    const msiAssets = best.assets.filter((item) => item.kind === 'msi');
    const asset = exeAssets.find((item) => !item.fileName.includes('.en-US'))
      ?? exeAssets[0]
      ?? msiAssets.find((item) => !item.fileName.includes('.en-US'))
      ?? msiAssets[0];
    if (!asset) return null;
    return { version: best.version, fileName: asset.fileName, url: asset.url, sha256: null };
  };
  return { stable: choose('stable'), beta: choose('beta') };
}

/** Parse a line such as "<64 hex> *Everything-1.4.1.1032.x64-Setup.exe". */
export function parseEverythingChecksum(text, fileName) {
  const wanted = String(fileName ?? '').toLowerCase();
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const match = /^\s*([0-9a-fA-F]{64})\s+\*?(.+?)\s*$/.exec(line);
    if (!match) continue;
    const name = match[2].replace(/^.*[\\/]/, '').toLowerCase();
    if (name === wanted) return match[1].toLowerCase();
  }
  return null;
}

async function fetchEverythingChecksum(version, fileName, { fetchImpl, timeoutMs } = {}) {
  const url = `https://www.voidtools.com/Everything-${version}.sha256`;
  try {
    const text = await downloadText(url, { fetchImpl, timeoutMs, headers: { accept: 'text/plain' } });
    return parseEverythingChecksum(text, fileName);
  } catch {
    return null;
  }
}

async function fetchEverythingCatalogUncached({ fetchImpl, arch, timeoutMs } = {}) {
  const html = await downloadText(EVERYTHING_DOWNLOADS_URL, { fetchImpl, timeoutMs });
  const catalog = parseEverythingDownloads(html, arch);
  for (const channel of ['stable', 'beta']) {
    const release = catalog[channel];
    if (release) release.sha256 = await fetchEverythingChecksum(release.version, release.fileName, { fetchImpl, timeoutMs });
  }
  return catalog;
}

/** Latest stable/beta installers with checksums, cached for six hours. */
export async function getEverythingCatalog({ refresh = false, fetchImpl, arch = process.arch, timeoutMs = DEFAULT_TIMEOUT_MS, now = Date.now } = {}) {
  const current = caches.everything;
  const fresh = current && current.arch === arch && now() < current.expiresAt;
  const recentlyForced = current && current.arch === arch && now() - current.refreshedAt < MIN_FORCE_REFRESH_MS;
  if (current && current.arch === arch && (refresh ? recentlyForced : fresh)) return current.value;
  if (inflight.everything) return inflight.everything;
  const pending = (async () => {
    const value = await fetchEverythingCatalogUncached({ fetchImpl, arch, timeoutMs });
    caches.everything = { arch, value, refreshedAt: now(), expiresAt: now() + UPDATE_CACHE_TTL_MS };
    return value;
  })();
  inflight.everything = pending;
  try { return await pending; } finally { if (inflight.everything === pending) inflight.everything = null; }
}
