/** Shared console-output helpers for the Host bridge and the MCP server. */

/** First trimmed line of text, or null when there is none. */
export function firstLine(text) {
  return String(text ?? '').trim().split(/\r?\n/)[0] || null;
}

/** Strip ANSI escapes, normalise CRLF, drop blank lines and trim the result. */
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
