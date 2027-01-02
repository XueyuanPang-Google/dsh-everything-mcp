# Changelog

All notable changes to **Everything Search for DeepSeek Harness** (`@local/everything-mcp`).
This project follows [Semantic Versioning](https://semver.org/). Versions are recorded in
`package.json`, the MCP server's `SERVER_VERSION` and this file; the repository does not yet
publish npm packages or GitHub Releases, and `private: true` keeps the package off npm.

## [1.3.0] — 2027-01-02

### Added

- **Everything environment card** in DeepSeek Harness: shown in DSH Settings and on the
  `everything-ui` component row's Configure page (Plugins → Everything search → Settings tab →
  Included components → `everything-ui` → Configure). It reports live status and versions, links
  to the official website and download page, installs or downloads Everything through winget
  with a confirmation and log output, and starts Everything when it is installed but not running.
  Install, download and start are limited to the local machine; a missing winget falls back to
  the official download page.
- **Host action bridge** (`index.js`): authenticated `POST /everything-mcp/actions` route with
  same-origin checks, a 16 KB body limit, loopback-only mutations and redacted status for
  non-local requests.
- **Licensing and project documents**: MIT [LICENSE](LICENSE),
  [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) with the full voidtools license text and
  `es.exe` 1.1.0.27 provenance/SHA-256, [SECURITY.md](SECURITY.md), this changelog and an English
  [README.en.md](README.en.md).
- **More tests and CI**: `test/host.test.mjs` and `test/client.test.mjs` alongside the existing
  suites; CI now runs a Node 22/24 matrix on `windows-latest` with `npm test`, `node --check` for
  `index.js`, `client.js` and `server/mcp-server.mjs`, the protocol smoke test, `npm pack`
  required-file assertions and an `es.exe` SHA-256 baseline check.
- `.gitattributes` (LF text, binary `es.exe`/images) and `package.json` metadata: `license`,
  `author`, `keywords`, `./package.json` export, and `publishConfig.access = public` for a
  possible future release.

### Changed

- Version unified at **1.3.0** in `package.json` and the MCP server's `SERVER_VERSION`.
- README, English README and `docs/INSTALL.md` now state the real UI locations, the three rows
  inserted by `cordis.patch.yml` (`mcp-everything`, `everything-ui`,
  `skill-filesystem-everything`), the actual package contents, and that this package is
  installed from GitHub only — it is not on npm.
- Upgrade guidance: an unpinned GitHub install (`github:XueyuanPang-Google/dsh-everything-mcp`)
  is not eligible for the plugin page's update flow, which only covers registry installs or Git
  specs pinned to a full 40-character commit. Upgrade by removing the bundle and adding the
  repository address again (or `git pull` for a local clone and reload the bundle).
- Hardened the Host and MCP server: winget/status probe caching, fallback for older winget
  versions without `--silent`/`--disable-interactivity`, installer folder resolved from the
  Windows known Downloads folder (OneDrive redirection), only absolute `PATH` entries accepted,
  rejection of dash-leading query/filter values, process-tree cleanup on cancellation, output
  byte caps and graceful settlement when a descendant keeps stdio open.
- Polished the environment card for accessibility, keyboard use, confirm focus/Escape handling,
  double-click guards, live regions, retry/error states, auto polling that pauses in hidden tabs,
  copying the winget install command, and UI dictionaries for the DSH built-in locales, keeping
  the single `settings.section` card.
- README test counts no longer hard-code a number that drifts as suites grow.

### Fixed

- Restored the desktop action bridge after the UI refactor and removed duplicate UI cards so one
  `settings.section` registration serves the card without rendering it twice.
- `unsafe` Everything switches are rejected consistently in `show` and `cli`; search paging never
  splits a result row and distinguishes “no matches” from an out-of-range offset.

## [1.2.0] — 2026-12-28

### Added

- Initial public bundle: a self-contained stdio MCP server (`server/mcp-server.mjs`) with six
  tools — `mcp__everything__search`, `mcp__everything__count`, `mcp__everything__export`,
  `mcp__everything__show`, `mcp__everything__cli`, `mcp__everything__status` — zero npm
  dependencies, Windows-only bundle platform guard and the bundled `es.exe` 1.1.0.27.
- `everything-search` skill with query-syntax and command-line references.
- DeepSeek Harness bundle manifest (`cordis.patch.yml` with `mcp-everything`,
  `everything-ui` and `skill-filesystem-everything`), plugin icon, detail preview, hero banner
  and Chinese README.
- `node:test` suites for the MCP server and the Host/UI helpers, a protocol smoke script and a
  Windows GitHub Actions workflow on Node 22.

### Earlier history

- `1.0.0` and `1.1.0` were internal development iterations and were never released under
  separate versions; the first versioned commit in this repository is `1.2.0`.

[1.3.0]: https://github.com/XueyuanPang-Google/dsh-everything-mcp/commits/main
[1.2.0]: https://github.com/XueyuanPang-Google/dsh-everything-mcp/commits/main
