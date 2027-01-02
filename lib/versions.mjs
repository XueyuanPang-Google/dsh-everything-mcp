/** Version parsing and comparison for Everything, es.exe and plugin releases. */

/** Parse a dotted numeric version with an optional trailing alpha/beta letter. */
export function parseVersion(value) {
  const match = /^\s*(\d+(?:\.\d+)*)([a-zA-Z]*)\s*$/.exec(String(value ?? ''));
  if (!match) return null;
  return {
    parts: match[1].split('.').map((part) => Number.parseInt(part, 10)),
    suffix: match[2].toLowerCase(),
  };
}

/**
 * Compare two version strings. Returns a negative number when a < b, 0 when equal
 * and a positive number when a > b. Numeric parts win first; when they are equal,
 * a stable release (no suffix) sorts after beta ('b') and alpha ('a').
 */
export function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left && !right) return 0;
  if (!left) return -1;
  if (!right) return 1;
  const length = Math.max(left.parts.length, right.parts.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (left.parts[index] ?? 0) - (right.parts[index] ?? 0);
    if (difference !== 0) return difference < 0 ? -1 : 1;
  }
  const rank = (suffix) => (suffix === '' ? 3 : suffix === 'b' ? 2 : suffix === 'a' ? 1 : 0);
  const leftRank = rank(left.suffix);
  const rightRank = rank(right.suffix);
  if (leftRank !== rightRank) return leftRank < rightRank ? -1 : 1;
  if (left.suffix === right.suffix) return 0;
  return left.suffix < right.suffix ? -1 : 1;
}
