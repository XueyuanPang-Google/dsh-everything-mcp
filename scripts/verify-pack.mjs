// Verify that the npm package includes every runtime and documentation asset.
// Usage: node scripts/verify-pack.mjs
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const required = [
  'package.json', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'README.md', 'README.en.md',
  'CHANGELOG.md', 'SECURITY.md', 'cordis.patch.yml', 'index.js', 'client.js', 'icon.svg',
  'lib/everything-paths.mjs', 'lib/system-tool.mjs', 'lib/text.mjs',
  'lib/versions.mjs', 'lib/zip.mjs', 'lib/update-sources.mjs',
  'locale/en.json', 'locale/zh.json', 'docs/DETAIL.md', 'docs/DETAIL.zh.md', 'docs/INSTALL.md',
  'docs/preview.svg', 'docs/preview.zh.svg', 'assets/hero.svg', 'server/mcp-server.mjs',
  'server/bin/es.exe', 'skills/everything/SKILL.md', 'skills/everything/references/everything-cli.md',
  'skills/everything/references/query-syntax.md', 'scripts/smoke.mjs',
];

let raw;
try {
  // A fixed command string avoids DEP0190 while still letting Windows resolve npm.cmd.
  raw = execSync('npm pack --dry-run --json', { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
} catch (error) {
  console.error(error.stdout || '');
  console.error(error.stderr || error.message);
  process.exit(1);
}

// npm sometimes prefixes notices before the JSON document; start at the first bracket.
const start = raw.search(/[\[{]/);
if (start < 0) { console.error('No JSON in npm pack output:\n' + raw); process.exit(1); }
let parsed;
try { parsed = JSON.parse(raw.slice(start)); } catch (error) {
  console.error('Could not parse npm pack JSON: ' + error.message + '\n' + raw);
  process.exit(1);
}
const entry = Array.isArray(parsed) ? parsed[0] : (Array.isArray(parsed?.files) ? parsed : Object.values(parsed ?? {})[0]);
const files = (entry?.files ?? []).map((file) => file.path);
const missing = required.filter((file) => !files.includes(file));
if (missing.length > 0) {
  console.error('Missing required files in npm pack output: ' + missing.join(', '));
  process.exit(1);
}
console.log(`npm pack contains all ${required.length} required files (${files.length} files total).`);
