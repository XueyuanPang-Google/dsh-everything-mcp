/** Official release discovery and verified downloads for Everything and es.exe. */
import { createHash } from 'node:crypto';
import { compareVersions } from './versions.mjs';

export const ES_LATEST_URL = 'https://api.github.com/repos/voidtools/ES/releases/latest';
export const ES_RELEASE_PAGE_URL = 'https://github.com/voidtools/ES/releases/latest';
export const PLUGIN_RELEASES_URL = 'https://api.github.com/repos/XueyuanPang-Google/dsh-everything-mcp/releases/latest';
export const PLUGIN_RELEASE_PAGE_URL = 'https://github.com/XueyuanPang-Google/dsh-everything-mcp/releases/latest';
export const EVERYTHING_DOWNLOADS_URL = 'https://www.voidtools.com/downloads/';
const USER_AGENT = 'dsh-everything-mcp/1.7.0';
const DEFAULT_TIMEOUT_MS = 20000;
const UPDATE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MIN_FORCE_REFRESH_MS = 15 * 1000;
const ES_MAX_BYTES = 5 * 1024 * 1024;
const EVERYTHING_MAX_BYTES = 120 * 1024 * 1024;

const caches = { es: null, everything: null, plugin: null };
const inflight = { es: null, everything: null, plugin: null };

/** Forget cached release metadata (used by tests and after an explicit refresh). */
export function resetUpdateCaches() {
  caches.es = null;
  caches.everything = null;
  caches.plugin = null;
  inflight.es = null;
  inflight.everything = null;
  inflight.plugin = null;
}

/**
 * GitHub proxy prefixes from EVERYTHING_GH_PROXY (or GH_PROXY), comma-separated.
 * A prefix is either a base URL (https://gh-proxy.com/) or a template containing {url}.
 * Only http(s) prefixes are accepted; invalid entries are ignored so direct access still works.
 */
export function normalizeGhProxies(env = process.env) {
  const raw = env && typeof env.EVERYTHING_GH_PROXY === 'string'
    ? env.EVERYTHING_GH_PROXY
    : (env && typeof env.GH_PROXY === 'string' ? env.GH_PROXY : '');
  const proxies = [];
  for (const item of raw.split(',')) {
    let prefix = item.trim();
    if (prefix === '') continue;
    if (prefix.includes('{url}')) {
      if (!/^https?:\/\//i.test(prefix)) continue;
    } else {
      if (!/^https?:\/\//i.test(prefix)) continue;
      prefix = prefix.replace(/\/+$/, '') + '/';
    }
    if (!proxies.includes(prefix)) proxies.push(prefix);
  }
  return proxies;
}

/** Build the proxied URL for a GitHub URL (base prefix + full URL, or {url} template). */
export function proxyUrl(prefix, url) {
  return prefix.includes('{url}') ? prefix.split('{url}').join(url) : prefix + url;
}

function proxiedCandidates(proxies, url, headers = {}) {
  return [...proxies.map((prefix) => ({ url: proxyUrl(prefix, url), headers })), { url, headers }];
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

function cancelledError() {
  const error = new Error('The update was cancelled.');
  error.code = 'cancelled';
  return error;
}

async function request(url, { fetchImpl = globalThis.fetch, headers = {}, timeoutMs = DEFAULT_TIMEOUT_MS, signal } = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('This Node runtime does not provide fetch.');
  if (signal && signal.aborted) throw cancelledError();
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  let timedOut = false;
  const timer = controller ? setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs) : null;
  const onAbort = () => { if (controller) controller.abort(); };
  if (signal && controller) signal.addEventListener('abort', onAbort, { once: true });
  try {
    return await fetchImpl(url, {
      headers: { 'user-agent': USER_AGENT, ...headers },
      redirect: 'follow',
      signal: controller ? controller.signal : undefined,
    });
  } catch (error) {
    if (signal && signal.aborted) throw cancelledError();
    if (timedOut || (error && error.name === 'AbortError')) throw timeoutError(url, timeoutMs);
    throw error;
  } finally {
    if (timer !== null) clearTimeout(timer);
    if (signal && controller) signal.removeEventListener('abort', onAbort);
  }
}

async function readBuffer(response, url, maxBytes, { onProgress, signal } = {}) {
  if (response && response.ok === false) {
    throw new Error(`HTTP ${response.status ?? 'error'} while fetching ${url}.`);
  }
  const declared = Number(response?.headers?.get?.('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error(`Response from ${url} is larger than the ${maxBytes}-byte limit.`);
  }
  if (response?.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;
    try {
      while (true) {
        if (signal && signal.aborted) throw cancelledError();
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = Buffer.from(value);
        received += chunk.length;
        if (received > maxBytes) {
          try { await reader.cancel(); } catch { /* ignore */ }
          throw new Error(`Response from ${url} is larger than the ${maxBytes}-byte limit.`);
        }
        chunks.push(chunk);
        if (typeof onProgress === 'function') {
          try { onProgress(received, Number.isFinite(declared) ? declared : null); } catch { /* ignore progress callback errors */ }
        }
      }
    } finally {
      try { reader.releaseLock(); } catch { /* ignore */ }
    }
    return Buffer.concat(chunks);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > maxBytes) {
    throw new Error(`Response from ${url} is larger than the ${maxBytes}-byte limit.`);
  }
  if (typeof onProgress === 'function') {
    try { onProgress(buffer.length, Number.isFinite(declared) ? declared : null); } catch { /* ignore */ }
  }
  return buffer;
}

/** Download a URL into memory with a hard byte cap, timeout, optional abort signal and progress callback. */
export async function downloadBuffer(url, {
  fetchImpl = globalThis.fetch,
  headers = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxBytes = EVERYTHING_MAX_BYTES,
  signal,
  onProgress,
} = {}) {
  const response = await request(url, { fetchImpl, headers, timeoutMs, signal });
  return readBuffer(response, url, maxBytes, { onProgress, signal });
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

async function fetchLatestEsReleaseUncached({ fetchImpl, arch, timeoutMs, proxies = [] } = {}) {
  const suffix = releaseArch(arch);
  if (!suffix) {
    const error = new Error(`No es.exe release asset is published for architecture '${arch}'.`);
    error.code = 'unsupported-arch';
    throw error;
  }
  let apiError = null;
  for (const candidate of proxiedCandidates(proxies, ES_LATEST_URL, { accept: 'application/vnd.github+json' })) {
    try {
      const response = await request(candidate.url, { fetchImpl, timeoutMs, headers: candidate.headers });
      if (response && response.ok === false) {
        throw new Error(`GitHub API returned HTTP ${response.status ?? 'error'}.`);
      }
      const release = await response.json();
      return parseEsRelease(release, arch);
    } catch (error) {
      apiError = error;
    }
  }
  // API can be blocked while the release page is reachable (directly or through a GitHub proxy).
  let pageError = null;
  for (const candidate of proxiedCandidates(proxies, ES_RELEASE_PAGE_URL, { accept: 'text/html' })) {
    try {
      const response = await request(candidate.url, { fetchImpl, timeoutMs, headers: candidate.headers });
      if (response && response.ok === false) {
        throw new Error(`GitHub release page returned HTTP ${response.status ?? 'error'}.`);
      }
      const html = await response.text();
      let tag = '';
      const finalUrl = typeof response.url === 'string' ? response.url : '';
      const urlMatch = /\/releases\/tag\/([^/?#]+)/.exec(finalUrl);
      if (urlMatch) tag = decodeURIComponent(urlMatch[1]);
      if (!tag) {
        const htmlMatch = /\/releases\/tag\/([^"'?#<>]+)/.exec(html);
        if (htmlMatch) tag = decodeURIComponent(htmlMatch[1]);
      }
      tag = tag.trim().replace(/^v/i, '');
      if (tag === '') throw new Error('Could not determine the latest ES release tag.');
      const assetName = `ES-${tag}.${suffix}.zip`;
      const browserUrl = `https://github.com/voidtools/ES/releases/download/${tag}/${assetName}`;
      return parseEsRelease({
        tag_name: tag,
        assets: [{ name: assetName, size: null, url: null, browser_download_url: browserUrl, digest: null }],
      }, arch);
    } catch (error) {
      pageError = error;
    }
  }
  throw apiError ?? pageError ?? new Error('Could not reach GitHub for the latest ES release.');
}

/** Latest official ES release, cached for six hours and shared across concurrent callers. */
export async function getLatestEsRelease({ refresh = false, fetchImpl, arch = process.arch, timeoutMs = DEFAULT_TIMEOUT_MS, now = Date.now, env = process.env, proxies } = {}) {
  const ghProxies = proxies ?? normalizeGhProxies(env);
  const cacheKey = `${arch}|${ghProxies.join(',')}`;
  const current = caches.es;
  const fresh = current && current.key === cacheKey && now() < current.expiresAt;
  const recentlyForced = current && current.key === cacheKey && now() - current.refreshedAt < MIN_FORCE_REFRESH_MS;
  if (current && current.key === cacheKey && (refresh ? recentlyForced : fresh)) return current.value;
  if (inflight.es) return inflight.es;
  const pending = (async () => {
    const value = await fetchLatestEsReleaseUncached({ fetchImpl, arch, timeoutMs, proxies: ghProxies });
    caches.es = { key: cacheKey, value, refreshedAt: now(), expiresAt: now() + UPDATE_CACHE_TTL_MS };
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

/** Parse the GitHub release of this plugin into version and release page URL. */
export function parsePluginRelease(release) {
  const version = String(release?.tag_name ?? '').trim().replace(/^v/i, '');
  if (version === '') throw new Error('The plugin release does not declare a tag.');
  const releaseUrl = typeof release?.html_url === 'string' && release.html_url !== ''
    ? release.html_url
    : `https://github.com/XueyuanPang-Google/dsh-everything-mcp/releases/tag/${encodeURIComponent(version)}`;
  return { version, releaseUrl, publishedAt: typeof release?.published_at === 'string' ? release.published_at : null };
}

async function fetchLatestPluginReleaseUncached({ fetchImpl, timeoutMs, proxies = [] } = {}) {
  let apiError = null;
  for (const candidate of proxiedCandidates(proxies, PLUGIN_RELEASES_URL, { accept: 'application/vnd.github+json' })) {
    try {
      const response = await request(candidate.url, { fetchImpl, timeoutMs, headers: candidate.headers });
      if (response && response.ok === false) throw new Error(`GitHub API returned HTTP ${response.status ?? 'error'}.`);
      return parsePluginRelease(await response.json());
    } catch (error) {
      apiError = error;
    }
  }
  let pageError = null;
  for (const candidate of proxiedCandidates(proxies, PLUGIN_RELEASE_PAGE_URL, { accept: 'text/html' })) {
    try {
      const response = await request(candidate.url, { fetchImpl, timeoutMs, headers: candidate.headers });
      if (response && response.ok === false) throw new Error(`GitHub release page returned HTTP ${response.status ?? 'error'}.`);
      const html = await response.text();
      let tag = '';
      const finalUrl = typeof response.url === 'string' ? response.url : '';
      const urlMatch = /\/releases\/tag\/([^/?#]+)/.exec(finalUrl);
      if (urlMatch) tag = decodeURIComponent(urlMatch[1]);
      if (!tag) {
        const htmlMatch = /\/releases\/tag\/([^"'?#<>]+)/.exec(html);
        if (htmlMatch) tag = decodeURIComponent(htmlMatch[1]);
      }
      tag = tag.trim().replace(/^v/i, '');
      if (tag === '') throw new Error('Could not determine the latest plugin release tag.');
      return parsePluginRelease({ tag_name: tag });
    } catch (error) {
      pageError = error;
    }
  }
  throw apiError ?? pageError ?? new Error('Could not reach GitHub for the latest plugin release.');
}

/** Latest release of this plugin, cached for six hours and keyed by proxy configuration. */
export async function getLatestPluginRelease({ refresh = false, fetchImpl, timeoutMs = DEFAULT_TIMEOUT_MS, now = Date.now, env = process.env, proxies } = {}) {
  const ghProxies = proxies ?? normalizeGhProxies(env);
  const cacheKey = ghProxies.join(',');
  const current = caches.plugin;
  const fresh = current && current.key === cacheKey && now() < current.expiresAt;
  const recentlyForced = current && current.key === cacheKey && now() - current.refreshedAt < MIN_FORCE_REFRESH_MS;
  if (current && current.key === cacheKey && (refresh ? recentlyForced : fresh)) return current.value;
  if (inflight.plugin) return inflight.plugin;
  const pending = (async () => {
    const value = await fetchLatestPluginReleaseUncached({ fetchImpl, timeoutMs, proxies: ghProxies });
    caches.plugin = { key: cacheKey, value, refreshedAt: now(), expiresAt: now() + UPDATE_CACHE_TTL_MS };
    return value;
  })();
  inflight.plugin = pending;
  try { return await pending; } finally { if (inflight.plugin === pending) inflight.plugin = null; }
}
