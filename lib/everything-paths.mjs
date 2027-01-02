/** Shared Everything executable lookup helpers for the Host bridge and the MCP server. */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** The es.exe bundled with the plugin (server/bin/es.exe), resolved relative to this module. */
export const BUNDLED_ES_PATH = path.join(HERE, '..', 'server', 'bin', 'es.exe');

/** Resolve es.exe: EVERYTHING_ES_PATH when configured, else the bundled copy. */
export function resolveEsPath(env = process.env) {
  const configured = typeof env.EVERYTHING_ES_PATH === 'string' ? env.EVERYTHING_ES_PATH.trim() : '';
  return configured || BUNDLED_ES_PATH;
}

/** Candidate Everything.exe paths: the configured override followed by the standard install folders. */
export function exeCandidates(env = process.env) {
  return [
    env.EVERYTHING_EXE_PATH,
    'C:\\Program Files\\Everything\\Everything.exe',
    'C:\\Program Files (x86)\\Everything\\Everything.exe',
  ].map((candidate) => (typeof candidate === 'string' ? candidate.trim() : candidate)).filter(Boolean);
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

/** Locate Everything.exe from the explicit candidates first, then absolute PATH entries. */
export function locateEverythingExe({ candidates, pathEnv, env = process.env } = {}) {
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
