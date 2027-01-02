#!/usr/bin/env node
/**
 * Everything MCP server — stdio JSON-RPC bridge to Everything (voidtools) on Windows.
 *
 * Search runs through the official Everything command-line interface (es.exe);
 * window and database actions drive Everything.exe with its documented switches.
 * No third-party Node packages are required.
 */

import { spawn } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

const SERVER_NAME = 'everything';
const SERVER_VERSION = '1.3.0';
const SUPPORTED_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

const BUNDLED_ES_PATH = path.join(HERE, 'bin', 'es.exe');
function esPath() {
  return process.env.EVERYTHING_ES_PATH || BUNDLED_ES_PATH;
}

function exeCandidates() {
  return [
    process.env.EVERYTHING_EXE_PATH,
    'C:\\Program Files\\Everything\\Everything.exe',
    'C:\\Program Files (x86)\\Everything\\Everything.exe',
  ].filter(Boolean);
}

const ES_TIMEOUT_MS = 30000;
const EVERYTHING_DOWNLOAD_URL = 'https://www.voidtools.com/downloads/';
// Kept below the harness's tool-result pruning budget so a full page of results
// survives intact instead of losing its middle.
const MAX_OUTPUT_CHARS = 8000;

/* ---------------------------------------------------------------- helpers */

function locateEverythingExe({ candidates = exeCandidates(), pathEnv = process.env.PATH || process.env.Path || '' } = {}) {
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  for (const rawDir of pathEnv.split(path.delimiter)) {
    const dir = rawDir.trim().replace(/^"(.*)"$/, '$1');
    if (dir === '') continue;
    const candidate = path.join(dir, 'Everything.exe');
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/** Shown when Everything.exe cannot be found: the plugin does not bundle Everything itself. */
function missingEverythingMessage() {
  return `Everything is not installed (or not found in standard locations or PATH), so its search index is unavailable. Download and install Everything from ${EVERYTHING_DOWNLOAD_URL}, start it once, then retry. If it is installed in a custom folder, set EVERYTHING_EXE_PATH to the full path of Everything.exe.`;
}

/** Shown when Everything is installed but es.exe reports that it is not running. */
function notRunningEverythingMessage(exe) {
  return `Everything is installed at ${exe} but is not running, so its search index cannot be queried. Start it with mcp__everything__cli with args ["-startup"], or open Everything from the Start menu, then retry.`;
}

/**
 * Run a program, capture raw stdout/stderr.
 * @returns {Promise<{ok: boolean, code: number|null, stdout: Buffer, stderr: Buffer, failure?: string}>}
 */
function run(program, args, { timeoutMs = ES_TIMEOUT_MS, detached = false, signal } = {}) {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve({ ok: false, code: null, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0), failure: 'cancelled' });
      return;
    }
    let child;
    try {
      child = spawn(program, args, {
        windowsHide: !detached,
        detached,
        stdio: detached ? 'ignore' : ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      resolve({ ok: false, code: null, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0), failure: String(error?.message ?? error) });
      return;
    }

    if (detached) {
      child.once('error', (error) => resolve({
        ok: false, code: null, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0),
        failure: String(error?.message ?? error),
      }));
      child.once('spawn', () => resolve({ ok: true, code: null, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0) }));
      child.unref();
      return;
    }

    const out = [];
    const err = [];
    let settled = false;
    let timedOut = false;
    const terminate = () => {
      try { child.kill(); } catch { /* already gone */ }
    };
    const timer = setTimeout(() => {
      timedOut = true;
      terminate();
    }, timeoutMs);
    const onAbort = () => terminate();
    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve(result);
    };

    child.stdout.on('data', (chunk) => out.push(chunk));
    child.stderr.on('data', (chunk) => err.push(chunk));
    child.on('error', (error) => finish({
      ok: false, code: null, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0),
      failure: String(error?.message ?? error),
    }));
    child.on('close', (code, closeSignal) => finish({
      ok: code === 0 && !timedOut && !signal?.aborted,
      code,
      stdout: Buffer.concat(out),
      stderr: Buffer.concat(err),
      failure: signal?.aborted ? 'cancelled' : timedOut ? `timed out after ${timeoutMs} ms` : closeSignal ? `terminated (${closeSignal})` : undefined,
    }));
  });
}

/** Split one delimited line, honouring es.exe's double-quoted fields. */
function splitDelimitedLine(line, delimiter) {
  const fields = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (inQuotes) {
      if (char === '"') {
        if (line[i + 1] === '"') { field += '"'; i += 1; } else { inQuotes = false; }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"' && field === '') { inQuotes = true; continue; }
    if (char === delimiter) { fields.push(field); field = ''; continue; }
    field += char;
  }
  fields.push(field);
  return fields;
}

/** Parse es.exe -tsv output into {header, rows}. */
function parseTsv(text) {
  const lines = text.split(/\r?\n/).filter((line) => line.length > 0);
  if (lines.length === 0) return { header: null, rows: [] };
  return {
    header: splitDelimitedLine(lines[0], '\t'),
    rows: lines.slice(1).map((line) => splitDelimitedLine(line, '\t')),
  };
}

function formatBytes(size) {
  if (!Number.isFinite(size)) return `${size} bytes`;
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let value = size;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return unit === 0 ? `${size} ${units[0]}` : `${value.toFixed(1)} ${units[unit]}`;
}

class ToolError extends Error {}

function clampInteger(value, fallback, min, max) {
  const parsed = Number.isFinite(value) ? Math.trunc(value) : fallback;
  return Math.min(max, Math.max(min, parsed));
}

/* --------------------------------------------------------- argument build */

const COLUMN_SWITCH = {
  full_path: '-full-path-and-name',
  name: '-name',
  path: '-path-column',
  extension: '-extension',
  size: '-size',
  date_created: '-date-created',
  date_modified: '-date-modified',
  date_accessed: '-date-accessed',
  attributes: '-attributes',
  run_count: '-run-count',
};

const SORT_NAMES = new Set([
  'name', 'path', 'size', 'extension', 'date-created', 'date-modified',
  'date-accessed', 'attributes', 'file-list-file-name', 'run-count',
  'date-recently-changed', 'date-run',
]);

/** Switches shared by every search-shaped tool. */
function buildFilterArgs(input) {
  if (input.files_only === true && input.folders_only === true) {
    throw new ToolError('files_only and folders_only cannot both be true; choose one or leave both false.');
  }
  const args = [];
  if (input.match_case === true) args.push('-i');
  if (input.match_whole_word === true) args.push('-ww');
  if (input.match_path === true) args.push('-p');
  if (input.diacritics === true) args.push('-a');
  if (typeof input.path === 'string' && input.path.trim() !== '') args.push('-path', input.path.trim());
  if (typeof input.parent === 'string' && input.parent.trim() !== '') args.push('-parent', input.parent.trim());
  if (input.folders_only === true) args.push('/ad');
  else if (input.files_only === true) args.push('/a-d');
  return args;
}

/** Everything switches that change the installation, services or journal state. */
const BLOCKED_SWITCH = /^-(?:uninstall(?:-.+)?|install(?:-.+)?|setup|unsetup|update|create-usn-journal|delete-usn-journal|enable-(?:run-as-admin|index-as-admin|update-notification)|disable-(?:run-as-admin|index-as-admin|update-notification)|start-(?:client-)?service|stop-(?:client-)?service)$/;

/** Refuse installation-affecting switches in both cli args and show options. */
function assertSafeCommandArgs(args) {
  for (const arg of args) {
    if (typeof arg !== 'string') continue;
    const trimmed = arg.trim();
    if (!trimmed.startsWith('-')) continue;
    const name = trimmed.split(/[\s=]/, 1)[0].toLowerCase();
    if (BLOCKED_SWITCH.test(name)) {
      throw new ToolError(`${name} changes the Everything installation, services or journal state; run it yourself outside the plugin.`);
    }
  }
}

function buildColumnArgs(columns) {
  const list = Array.isArray(columns) && columns.length > 0 ? columns : ['full_path'];
  const args = [];
  for (const column of list) {
    const flag = COLUMN_SWITCH[column];
    if (!flag) throw new ToolError(`Unknown column '${column}'. Use one of: ${Object.keys(COLUMN_SWITCH).join(', ')}.`);
    args.push(flag);
  }
  return args;
}

function buildSortArgs(input) {
  const args = [];
  if (typeof input.sort === 'string' && input.sort.trim() !== '') {
    const sortName = input.sort.trim().toLowerCase().replace(/_/g, '-');
    if (!SORT_NAMES.has(sortName)) {
      throw new ToolError(`Unknown sort '${input.sort}'. Use one of: ${[...SORT_NAMES].join(', ')}.`);
    }
    args.push('-sort', sortName);
  }
  if (input.sort_descending === true) args.push('-sort-descending');
  else if (input.sort_descending === false) args.push('-sort-ascending');
  return args;
}

/**
 * Split search text into argv tokens, keeping a "quoted phrase" as one token.
 *
 * es.exe joins its non-switch arguments with single spaces to build the search
 * text, but the OS quoting that a spawn adds around an argument containing a
 * space survives into that text and makes Everything match the whole argument
 * as one phrase. Passing each term separately keeps the query's own meaning:
 * "windows dll" stays two AND terms, while "\"annual report\"" stays a phrase.
 */
function tokenizeQuery(text) {
  const tokens = [];
  let current = '';
  let quoted = false;
  for (const char of text) {
    if (char === '"') {
      quoted = !quoted;
      current += char;
    } else if (!quoted && /\s/.test(char)) {
      if (current !== '') tokens.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  if (current !== '') tokens.push(current);
  return tokens.length > 0 ? tokens : [text];
}

function queryTail(query, regex) {
  const text = typeof query === 'string' ? query : '';
  return regex === true ? ['-r', text] : tokenizeQuery(text);
}

function requireQuery(query) {
  if (typeof query !== 'string' || query.trim() === '') {
    throw new ToolError('query is required: pass Everything search text, for example "report ext:pdf" or "ext:exe;dll".');
  }
  return query;
}

/** Run es.exe and turn its exit status into either text or a ToolError. */
async function esQuery(args, { signal } = {}) {
  const currentEsPath = esPath();
  if (!existsSync(currentEsPath)) {
    throw new ToolError(`es.exe was not found at ${currentEsPath}. Set EVERYTHING_ES_PATH to the Everything command-line interface, or reinstall this plugin.`);
  }
  const result = await run(currentEsPath, args, { signal });
  if (result.failure === 'cancelled') {
    throw new ToolError('The Everything command was cancelled.');
  }
  if (typeof result.failure === 'string' && result.failure.startsWith('timed out')) {
    throw new ToolError(`es.exe ${result.failure}; the query may be too broad or Everything may be busy.`);
  }
  if (result.failure && result.code === null) {
    throw new ToolError(`Could not run es.exe: ${result.failure}`);
  }
  const stdout = result.stdout.toString('utf8');
  const stderr = result.stderr.toString('utf8').trim();
  if (result.ok) return stdout;

  const detail = stderr !== '' ? stderr : 'no diagnostic on stderr';
  if (result.code === 8 || /IPC/i.test(detail) && /window/i.test(detail) || /not running/i.test(detail)) {
    const exe = locateEverythingExe();
    throw new ToolError(exe ? notRunningEverythingMessage(exe) : missingEverythingMessage());
  }
  if (result.code === 7) {
    throw new ToolError(`Everything rejected the IPC query (${detail}). Check that Everything allows IPC (allow_ipc).`);
  }
  throw new ToolError(`es.exe failed with exit code ${result.code}: ${detail}`);
}

function cap(text) {
  if (text.length <= MAX_OUTPUT_CHARS) return text;
  return `${text.slice(0, MAX_OUTPUT_CHARS)}\n# output truncated at ${MAX_OUTPUT_CHARS} characters; narrow the query or lower max_results.`;
}

/**
 * Render search results without ever cutting a TSV row in half. The header
 * reports the number of rows actually emitted, and the paging hint accounts
 * for rows dropped by the output budget.
 */
function formatSearchOutput({ query, total, offset, header, rows, maxChars = MAX_OUTPUT_CHARS }) {
  const shownQuery = query.length > 200 ? `${query.slice(0, 200)}…` : query;
  const columnHeader = (header ?? ['Filename']).join('\t');
  const rowLines = rows.map((row) => row.join('\t'));
  const compose = (count) => {
    const lines = [
      `# Everything search: ${shownQuery}`,
      `# total=${total === null ? 'unknown' : total} returned=${count} offset=${offset}`,
      columnHeader,
      ...rowLines.slice(0, count),
    ];
    if (count < rowLines.length) {
      lines.push(`# output truncated at ${maxChars} characters: showing ${count} of ${rowLines.length} fetched rows; narrow the query, lower max_results, or continue with offset=${offset + count}.`);
    }
    if (total !== null && offset + count < total) {
      lines.push(`# more results available: repeat with offset=${offset + count}`);
    }
    return lines.join('\n');
  };
  for (let count = rowLines.length; count >= 0; count -= 1) {
    const output = compose(count);
    if (output.length <= maxChars || count === 0) return output;
  }
  return compose(0);
}

/** Format the reply when a search returned no rows, distinguishing an out-of-range offset from no matches. */
function formatEmptySearchResult(query, total, offset) {
  const lines = [`# Everything search: ${query}`];
  if (total !== null && offset > 0 && offset >= total) {
    lines.push(total === 0
      ? `# offset=${offset} cannot be used: the query matched nothing`
      : `# offset=${offset} is past the end: only ${total} matching item${total === 1 ? '' : 's'}, so valid offsets are 0-${total - 1}`);
  } else {
    lines.push(`# no matching items${total === 0 ? ' (index reports 0 results)' : ''}`);
  }
  return lines.join('\n');
}

/* -------------------------------------------------------------- tool impls */

async function toolSearch(input, context = {}) {
  const query = requireQuery(input.query);
  const maxResults = clampInteger(input.max_results, 50, 1, 1000);
  const offset = clampInteger(input.offset, 0, 0, 100000);
  const columns = Array.isArray(input.columns) && input.columns.length > 0 ? input.columns : ['full_path'];

  const args = ['/cp', '65001', '-tsv', '-n', String(maxResults), '-o', String(offset)];
  args.push(...buildFilterArgs(input), ...buildColumnArgs(columns), ...buildSortArgs(input));
  args.push(...queryTail(query, input.regex === true));

  const stdout = await esQuery(args, { signal: context.signal });
  const { header, rows } = parseTsv(stdout);

  let total = null;
  if (input.include_total !== false) {
    const countArgs = ['/cp', '65001'];
    countArgs.push(...buildFilterArgs(input), '-get-result-count');
    countArgs.push(...queryTail(query, input.regex === true));
    const countOut = await esQuery(countArgs, { signal: context.signal });
    const parsed = Number.parseInt(countOut.trim().split(/\r?\n/).pop() ?? '', 10);
    if (Number.isFinite(parsed)) total = parsed;
  }

  if (rows.length === 0) {
    return formatEmptySearchResult(query, total, offset);
  }

  return formatSearchOutput({ query, total, offset, header, rows });
}

async function toolCount(input, context = {}) {
  const query = requireQuery(input.query);

  const countArgs = ['/cp', '65001', ...buildFilterArgs(input), '-get-result-count', ...queryTail(query, input.regex === true)];
  const countOut = await esQuery(countArgs, { signal: context.signal });
  const count = Number.parseInt(countOut.trim().split(/\r?\n/).pop() ?? '', 10);

  const lines = [`# Everything count: ${query}`, `count: ${Number.isFinite(count) ? count : countOut.trim()}`];

  if (input.total_size === true) {
    const sizeArgs = ['/cp', '65001', ...buildFilterArgs(input), '-get-total-size', ...queryTail(query, input.regex === true)];
    const sizeOut = await esQuery(sizeArgs, { signal: context.signal });
    const size = Number.parseInt(sizeOut.trim().split(/\r?\n/).pop() ?? '', 10);
    if (Number.isFinite(size)) lines.push(`total_size: ${size} bytes (${formatBytes(size)})`);
    else lines.push(`total_size: ${sizeOut.trim()}`);
  }
  return lines.join('\n');
}

const EXPORT_SWITCH = {
  csv: '-export-csv',
  tsv: '-export-tsv',
  txt: '-export-txt',
  efu: '-export-efu',
  m3u: '-export-m3u',
  m3u8: '-export-m3u8',
};

async function toolExport(input, context = {}) {
  const query = requireQuery(input.query);
  const format = typeof input.format === 'string' ? input.format : 'csv';
  const exportSwitch = EXPORT_SWITCH[format];
  if (!exportSwitch) throw new ToolError(`Unknown format '${format}'. Use one of: ${Object.keys(EXPORT_SWITCH).join(', ')}.`);

  if (typeof input.output_path !== 'string' || input.output_path.trim() === '') {
    throw new ToolError('output_path is required: pass an absolute .csv/.tsv/.txt/.efu/.m3u path to write.');
  }
  const outputPath = path.resolve(input.output_path);
  const directory = path.dirname(outputPath);
  if (!existsSync(directory)) throw new ToolError(`The destination directory does not exist: ${directory}`);

  const maxResults = clampInteger(input.max_results, 5000, 1, 100000);
  const args = ['/cp', '65001', '-n', String(maxResults)];
  args.push(...buildFilterArgs(input), ...buildColumnArgs(input.columns), ...buildSortArgs(input));
  if (input.no_header === true) args.push('-no-header');
  if (input.utf8_bom === true) args.push('-utf8-bom');
  args.push(exportSwitch, outputPath);
  args.push(...queryTail(query, input.regex === true));

  await esQuery(args, { signal: context.signal });
  if (!existsSync(outputPath)) {
    throw new ToolError(`es.exe did not create ${outputPath}; the query may have matched nothing.`);
  }
  return `# Everything export: ${query}\nfile: ${outputPath}\nformat: ${format}`;
}

const FOCUS = { search_edit: '-focus-search-edit', result_list: '-focus-result-list', folders_sidebar: '-focus-folders-sidebar' };

function buildShowArgs(input) {
  const args = [];
  if (typeof input.query === 'string' && input.query !== '') args.push('-search', input.query);
  if (typeof input.path === 'string' && input.path !== '') args.push('-path', input.path);
  if (typeof input.filter === 'string' && input.filter !== '') args.push('-filter', input.filter);
  if (typeof input.select === 'string' && input.select !== '') args.push('-select', input.select);
  if (typeof input.focus === 'string' && input.focus !== '') {
    const flag = FOCUS[input.focus];
    if (!flag) throw new ToolError(`Unknown focus '${input.focus}'. Use one of: ${Object.keys(FOCUS).join(', ')}.`);
    args.push(flag);
  }
  if (input.match_case === true) args.push('-case');
  if (input.match_whole_word === true) args.push('-whole-words');
  if (input.match_path === true) args.push('-match-path');
  if (input.regex === true) args.push('-regex');
  if (typeof input.sort === 'string' && input.sort.trim() !== '') {
    const sortName = input.sort.trim().toLowerCase().replace(/_/g, '-');
    if (!SORT_NAMES.has(sortName)) {
      throw new ToolError(`Unknown sort '${input.sort}'. Use one of: ${[...SORT_NAMES].join(', ')}.`);
    }
    args.push('-sort', sortName);
  }
  if (input.sort_descending === true) args.push('-sort-descending');
  else if (input.sort_descending === false) args.push('-sort-ascending');

  const options = Array.isArray(input.options) ? input.options : [];
  for (const option of options) {
    if (typeof option !== 'string' || !option.startsWith('-')) {
      throw new ToolError(`options must be documented Everything switches such as "-new-window" or "-sort size"; got ${JSON.stringify(option)}.`);
    }
    const tokens = option.split(/\s+/).filter(Boolean);
    assertSafeCommandArgs(tokens);
    args.push(...tokens);
  }
  return args;
}

async function toolShow(input, context = {}) {
  const args = buildShowArgs(input);
  if (args.length === 0) throw new ToolError('Nothing to do: pass query, path, filter, select, or options.');
  const exe = locateEverythingExe();
  if (!exe) throw new ToolError(missingEverythingMessage());

  // Everything forwards the switches to the running instance and exits, so the
  // outcome is whatever the window shows; waiting would only time out.
  const result = await run(exe, args, { detached: true, signal: context.signal });
  if (!result.ok && result.failure) throw new ToolError(`Could not start ${exe}: ${result.failure}`);
  const what = typeof input.query === 'string' && input.query !== '' ? `search "${input.query}"` : 'window commands';
  return `# Everything UI: ${what}\ncommand: ${exe} ${args.join(' ')}`;
}

async function toolCli(input, context = {}) {
  const rawArgs = input.args;
  if (!Array.isArray(rawArgs) || rawArgs.length === 0) {
    throw new ToolError('args is required: pass the Everything.exe switches as separate strings, for example ["-reindex"] or ["-search", "report", "-maximize"].');
  }
  const args = [];
  for (const arg of rawArgs) {
    if (typeof arg !== 'string') throw new ToolError('Every entry in args must be a string.');
    args.push(arg);
  }
  assertSafeCommandArgs(args);

  const exe = locateEverythingExe();
  if (!exe) throw new ToolError(missingEverythingMessage());
  const wait = input.wait === true;
  const timeoutMs = clampInteger(input.timeout_ms, 60000, 1000, 600000);
  const result = await run(exe, args, { timeoutMs, detached: !wait, signal: context.signal });
  if (result.failure === 'cancelled') {
    throw new ToolError('The Everything command was cancelled.');
  }
  if (typeof result.failure === 'string' && result.failure.startsWith('timed out')) {
    throw new ToolError(`Everything did not finish within ${timeoutMs} ms; the command was stopped. Re-run with a higher timeout_ms, or run without wait=true and check status later.`);
  }
  if (result.failure && result.code === null) throw new ToolError(`Could not run ${exe}: ${result.failure}`);

  const lines = [`# Everything command: ${args.join(' ')}`, `command: ${exe} ${args.join(' ')}`];
  if (wait) {
    lines.push(`exit_code: ${result.code === null ? 'still running (timeout)' : result.code}`);
    const stdout = result.stdout.toString('utf8').trim();
    const stderr = result.stderr.toString('utf8').trim();
    if (stdout !== '') lines.push(`stdout:\n${stdout}`);
    if (stderr !== '') lines.push(`stderr:\n${stderr}`);
  } else {
    lines.push('started in the background; pass wait=true for commands that block (-reindex, -save-db-now, -exit).');
  }
  return cap(lines.join('\n'));
}

async function toolStatus(input, context = {}) {
  const exe = locateEverythingExe();
  const currentEsPath = esPath();
  const esExists = existsSync(currentEsPath);
  const lines = [
    `everything_exe: ${exe ?? 'not found (standard locations or PATH)'}`,
    `es_path: ${currentEsPath}${esExists ? '' : ' (missing)'}`,
  ];
  let running = null;

  if (esExists) {
    const esVersion = await run(currentEsPath, ['-version'], { timeoutMs: 15000, signal: context.signal });
    const versionText = esVersion.stdout.toString('utf8').trim();
    lines.push(`es_version: ${versionText !== '' ? versionText.split(/\r?\n/)[0] : `unavailable (exit ${esVersion.code})`}`);

    const everythingVersion = await run(currentEsPath, ['-get-everything-version'], { timeoutMs: 15000, signal: context.signal });
    const everythingText = everythingVersion.stdout.toString('utf8').trim();
    if (everythingVersion.ok && everythingText !== '') {
      running = true;
      lines.push('everything_running: yes');
      lines.push(`everything_version: ${everythingText.split(/\r?\n/)[0]}`);
    } else {
      running = false;
      lines.push('everything_running: no');
      lines.push(`ipc_error: ${everythingVersion.stderr.toString('utf8').trim() || `es.exe exit ${everythingVersion.code}`}`);
    }
  }

  if (running === true) {
    lines.push('everything_installed: yes');
    if (!exe) lines.push('next_step: Everything is running, but Everything.exe was not found in standard locations or PATH; set EVERYTHING_EXE_PATH so show and cli can locate it.');
  } else if (exe) {
    lines.push('everything_installed: yes');
    if (running === false) lines.push('next_step: Everything is installed but not running. Start it with mcp__everything__cli args ["-startup"], or open Everything from the Start menu, then retry.');
  } else {
    lines.push('everything_installed: no (not found in standard locations or PATH)');
    lines.push(`install_hint: ${missingEverythingMessage()}`);
  }
  if (!esExists) lines.push('next_step: The bundled es.exe is missing; reinstall the plugin or set EVERYTHING_ES_PATH to a valid es.exe.');
  return lines.join('\n');
}

/* ------------------------------------------------------------ MCP catalog */

const FILTER_PROPERTIES = {
  match_case: { type: 'boolean', description: 'Match letter case exactly. Default false.' },
  match_whole_word: { type: 'boolean', description: 'Match whole words only. Default false.' },
  match_path: { type: 'boolean', description: 'Match against the full path and file name instead of the name alone. Default false.' },
  regex: { type: 'boolean', description: 'Treat query as a regular expression. Default false.' },
  diacritics: { type: 'boolean', description: 'Match diacritical marks exactly. Default false.' },
  path: { type: 'string', description: 'Restrict to subfolders and files inside this absolute folder path (-path).' },
  parent: { type: 'string', description: 'Restrict to files whose parent folder is exactly this path (-parent).' },
  folders_only: { type: 'boolean', description: 'Return folders only (/ad). Cannot be combined with files_only.' },
  files_only: { type: 'boolean', description: 'Return files only (/a-d). Cannot be combined with folders_only.' },
};

const TOOLS = [
  {
    name: 'search',
    description: 'Search the Windows Everything index for files and folders and return matching paths. Queries the index directly, so it is far faster than walking the filesystem and covers every indexed drive. Accepts Everything query syntax. Returns paths and metadata only, never file contents. An empty result means the item is not in the current index; it does not prove the file does not exist.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Everything search text. Syntax: ext:pdf;docx, path:src, size:>1mb, dm:today, content:word, "quoted phrase", !excluded, a|b, and wildcards.' },
        max_results: { type: 'integer', description: 'Maximum rows to return, 1-1000. Default 50.' },
        offset: { type: 'integer', description: 'Rows to skip, for paging past max_results. Default 0.' },
        columns: {
          type: 'array',
          items: { type: 'string', enum: Object.keys(COLUMN_SWITCH) },
          description: 'Columns to return, in order. Default ["full_path"].',
        },
        sort: { type: 'string', enum: [...SORT_NAMES], description: 'Sort column. Omit to keep the index order.' },
        sort_descending: { type: 'boolean', description: 'Descending (true) or ascending (false) sort order.' },
        include_total: { type: 'boolean', description: 'Also report the total match count, costing one extra query. Default true.' },
        ...FILTER_PROPERTIES,
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'count',
    description: 'Count Everything index matches for a query, optionally with their combined size, without listing them.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Everything search text.' },
        total_size: { type: 'boolean', description: 'Also report the combined size of the matches. Default false.' },
        ...FILTER_PROPERTIES,
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'export',
    description: 'Write Everything search results to a delimited or Everything file on disk.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Everything search text.' },
        output_path: { type: 'string', description: 'Absolute destination file path; its directory must exist.' },
        format: { type: 'string', enum: Object.keys(EXPORT_SWITCH), description: 'File layout. Default csv.' },
        max_results: { type: 'integer', description: 'Maximum rows to export, 1-100000. Default 5000.' },
        columns: {
          type: 'array',
          items: { type: 'string', enum: Object.keys(COLUMN_SWITCH) },
          description: 'Exported columns, in order. Default ["full_path"].',
        },
        sort: { type: 'string', enum: [...SORT_NAMES], description: 'Sort column.' },
        sort_descending: { type: 'boolean', description: 'Descending (true) or ascending (false) sort order.' },
        no_header: { type: 'boolean', description: 'Omit the column header row. Default false.' },
        utf8_bom: { type: 'boolean', description: 'Write a UTF-8 byte order mark. Default false.' },
        ...FILTER_PROPERTIES,
      },
      required: ['query', 'output_path'],
      additionalProperties: false,
    },
  },
  {
    name: 'show',
    description: 'Open the Everything window with a search, or drive window and layout switches on it. Use it to show the user results in the app; use search to read results yourself. Closing the last search window exits Everything, which then needs cli with ["-startup"] before a search works again.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search text to display (-search).' },
        path: { type: 'string', description: 'Folder sidebar selection (-path).' },
        filter: { type: 'string', description: 'Search filter name to select (-filter).' },
        select: { type: 'string', description: 'File name of the result to focus and select (-select).' },
        focus: { type: 'string', enum: Object.keys(FOCUS), description: 'Control to focus.' },
        match_case: { type: 'boolean', description: 'Enable case matching (-case).' },
        match_whole_word: { type: 'boolean', description: 'Enable whole-word matching (-whole-words).' },
        match_path: { type: 'boolean', description: 'Match the full path (-match-path).' },
        regex: { type: 'boolean', description: 'Enable regular expressions (-regex).' },
        sort: { type: 'string', enum: [...SORT_NAMES], description: 'Sort column (-sort).' },
        sort_descending: { type: 'boolean', description: 'Descending (true) or ascending (false) sort order.' },
        options: {
          type: 'array',
          items: { type: 'string' },
          description: 'Further documented Everything switches as strings, such as "-new-window", "-new-tab", "-maximize", "-fullscreen", "-ontop", "-details", "-thumbnails", "-preview", "-folders-sidebar", "-dark-theme", "-zoom 150". Closing switches such as "-close", "-close-all", "-toggle-window", "-minimize" are applied directly. Installation, uninstall, service, admin and USN-journal switches are refused.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'cli',
    description: 'Run Everything.exe with documented switches that this plugin does not otherwise expose: database and index maintenance, file lists, ETP, -exit, and session restore. Installation, uninstall, service, admin and USN-journal switches are refused. An unrecognized switch makes Everything open its Help window instead of acting, so pass only the documented forms.',
    inputSchema: {
      type: 'object',
      properties: {
        args: {
          type: 'array',
          items: { type: 'string' },
          description: 'Switches as separate strings, for example ["-reindex"], ["-folders", "D:\\data"], ["-save-db-now"], ["-instance", "work", "-search", "todo"].',
        },
        wait: { type: 'boolean', description: 'Wait for Everything to exit and return its output, needed for blocking switches such as -reindex and -exit. Default false.' },
        timeout_ms: { type: 'integer', description: 'Wait limit in milliseconds when wait is true, 1000-600000. Default 60000.' },
      },
      required: ['args'],
      additionalProperties: false,
    },
  },
  {
    name: 'status',
    description: 'Report whether Everything is running and reachable, with the Everything and es.exe versions and resolved executable paths.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
];

const HANDLERS = {
  search: toolSearch,
  count: toolCount,
  export: toolExport,
  show: toolShow,
  cli: toolCli,
  status: toolStatus,
};

/* --------------------------------------------------------------- transport */

let buffer = '';
const pending = new Set();
const inFlight = new Map();

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

async function handleRequest(request, context = {}) {
  const { method, params } = request;

  if (method === 'initialize') {
    const requested = typeof params?.protocolVersion === 'string' ? params.protocolVersion : SUPPORTED_PROTOCOL_VERSIONS[0];
    const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested) ? requested : SUPPORTED_PROTOCOL_VERSIONS[0];
    return {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
      instructions: 'Searches and controls the Everything index on this Windows machine. Use the search tool for filename lookups instead of walking the filesystem. Results are paths and metadata only, never file contents. An empty result means the item is not in the current index, not that it does not exist: unindexed volumes and an in-progress index rebuild both cause misses. Use read or grep for file contents, and prefer workspace-relative glob when an exact complete enumeration is required.',
    };
  }
  if (method === 'ping') return {};
  if (method === 'tools/list') return { tools: TOOLS };
  if (method === 'resources/list') return { resources: [] };
  if (method === 'resources/templates/list') return { resourceTemplates: [] };
  if (method === 'prompts/list') return { prompts: [] };
  if (method === 'tools/call') {
    const name = params?.name;
    const handler = HANDLERS[name];
    if (!handler) throw Object.assign(new Error(`Unknown tool '${name}'.`), { code: -32602 });
    try {
      const text = await handler(params?.arguments ?? {}, context);
      return { content: [{ type: 'text', text }] };
    } catch (error) {
      if (error instanceof ToolError) {
        return { content: [{ type: 'text', text: String(error.message) }], isError: true };
      }
      return { content: [{ type: 'text', text: `Everything tool failed: ${error?.message ?? error}` }], isError: true };
    }
  }
  throw Object.assign(new Error(`Method not found: ${method}`), { code: -32601 });
}

async function onMessage(message) {
  if (Array.isArray(message)) {
    for (const item of message) await onMessage(item);
    return;
  }
  if (message?.id === undefined || message?.id === null) {
    if (message?.method === 'notifications/cancelled') {
      const controller = inFlight.get(message.params?.requestId);
      if (controller) controller.abort();
    }
    return;
  }
  const controller = new AbortController();
  inFlight.set(message.id, controller);
  try {
    const result = await handleRequest(message, { signal: controller.signal });
    send({ jsonrpc: '2.0', id: message.id, result });
  } catch (error) {
    send({ jsonrpc: '2.0', id: message.id, error: { code: error?.code ?? -32603, message: error?.message ?? String(error) } });
  } finally {
    inFlight.delete(message.id);
  }
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const modulePath = path.resolve(fileURLToPath(import.meta.url));
let isMain = false;
if (entryPath !== '') {
  try {
    isMain = realpathSync(entryPath).toLowerCase() === realpathSync(modulePath).toLowerCase();
  } catch {
    // One of the paths is not resolvable (for example a nonexistent script); fall back to a lexical comparison.
    isMain = entryPath.toLowerCase() === modulePath.toLowerCase();
  }
}

if (isMain) {
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    buffer += chunk;
    if (buffer.charCodeAt(0) === 0xfeff) buffer = buffer.slice(1); // drop a stray BOM
    let index = buffer.indexOf('\n');
    while (index >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (line !== '') {
        try {
          pending.add(onMessage(JSON.parse(line)));
        } catch (parseError) {
          process.stderr.write(`Ignoring an unreadable input line: ${parseError.message}\n`);
          send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
        }
      }
      index = buffer.indexOf('\n');
    }
  });

  process.stdin.on('end', () => {
    Promise.allSettled([...pending]).then(() => process.exit(0));
  });
}

export {
  ToolError,
  SERVER_VERSION,
  SUPPORTED_PROTOCOL_VERSIONS,
  buildFilterArgs,
  buildSortArgs,
  buildShowArgs,
  assertSafeCommandArgs,
  tokenizeQuery,
  parseTsv,
  clampInteger,
  cap,
  formatSearchOutput,
  formatEmptySearchResult,
  locateEverythingExe,
  missingEverythingMessage,
  notRunningEverythingMessage,
  run,
  handleRequest,
};
