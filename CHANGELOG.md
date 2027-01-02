# Changelog

All notable changes to **Everything Search for DeepSeek Harness** (`@local/everything-mcp`).
This project follows [Semantic Versioning](https://semver.org/). Versions are recorded in
`package.json`, the MCP server's `SERVER_VERSION` and this file. Tagged GitHub Releases are
published from `v1.3.0` onward; npm packages are not published yet, and `private: true` keeps the
package off npm.

## [1.7.0] — 2027-01-03

### Added

- **Update progress and cancellation**: update actions now publish a live job snapshot through
  `update-progress` (phase, channel, downloaded/total bytes, cancelability). The card polls it
  while an update is running, shows phase-specific text and byte progress, and offers **Cancel
  update**. `cancel-update` aborts the active download or terminates the active winget process
  tree; a cancelled update leaves the previous files untouched. Cancellation is local-only while
  progress is readable remotely.
- **Stable ↔ Beta switching**: `checkUpdates` reports `currentNewer` for each Everything channel,
  and `updateEverything` accepts an explicit `allowDowngrade` flag. The card shows **Switch to
  1.4.x** when the current version is newer, warns that an older version will be reinstalled, skips
  winget, verifies the official installer SHA-256 and reports the switched version.
- **Plugin self-version check**: `checkUpdates` also reads this plugin's latest GitHub Release and
  returns `plugin: { currentVersion, latestVersion, updateAvailable, releaseUrl, error }`. The
  update section shows a Plugin row with a release link and a note that the plugin itself is
  reinstalled/reloaded from Plugins; `es.exe` and Everything continue updating independently.
- **Host version constants**: `PLUGIN_VERSION` in `index.js` is now checked by CI alongside
  `package.json`, `SERVER_VERSION` and the changelog. All new UI text is localized in the eight DSH
  built-in languages.

### Changed

- Update downloads accept an abort signal and report byte progress; `runCommand` accepts an abort
  signal and child hook so winget can be cancelled reliably. `runWingetCompat` stops retrying when
  cancelled.
- `downloadReleaseBuffer`, ES installer download and Everything installer download propagate the
  active job's signal and progress. The GitHub proxy is also used for plugin release discovery.
- README, INSTALL and SECURITY document progress/cancel, channel switching and the plugin version
  row.

### Fixed

- Cancelling during metadata, download, verification or winget never overwrites the previous
  `es.exe` or launches an unverified Everything installer.

## [1.6.1] — 2027-01-03

### Fixed

- When the browser client is newer than the Host plugin (for example after a local update without
  reloading the bundle), `updates` / `update-*` returning HTTP 400 `invalid-action` is now shown as
  a dedicated `host-outdated` message explaining how to reload: disable and re-enable **Everything
  search** in **Plugins**, or restart DSH. The technical details still record the original HTTP
  response, and README/INSTALL troubleshooting documents the same steps.
- This avoids the misleading generic “unknown action” error while the stale Host is being reloaded.

## [1.6.0] — 2027-01-03

### Added

- **GitHub proxy support for es.exe updates**: `EVERYTHING_GH_PROXY` (or `GH_PROXY`) accepts one or
  more comma-separated GitHub proxy prefixes, either as a base URL (`https://gh-proxy.com/`, full
  original URL appended) or as a `{url}` template. `es.exe` release discovery and ZIP downloads try
  the configured proxies first and fall back to direct GitHub access. If the GitHub API is
  unreachable, the latest tag is read from the release page instead, so updates still work when
  only `github.com` is reachable. Downloads still verify the GitHub digest when present and the
  extracted binary's `-version` output.
- **System HTTP(S) proxy guidance**: on Node 24+, setting `NODE_USE_ENV_PROXY=1` with
  `HTTPS_PROXY` / `HTTP_PROXY` before starting DSH lets Node's built-in fetch use a standard proxy;
  `NO_PROXY` is honoured. Documented in README and INSTALL.

### Changed

- Update-source tests now cover proxy prefix normalization, `{url}` templates, proxy-first
  discovery and asset downloads, direct fallback, and release-page tag parsing when the API is
  unavailable. Version bumped to 1.6.0 in `package.json`, `SERVER_VERSION` and docs.
- `SECURITY.md` documents that GitHub proxies are opt-in and therefore trusted for the metadata
  and archive they serve, while digest/version verification and Everything's official SHA-256
  requirement remain enforced.

## [1.5.0] — 2027-01-03

### Added

- **Update checking and one-click updates in the environment card**: an **Updates** section
  automatically checks once when Everything is installed and offers a **Check for updates**
  button. It shows the current and latest `es.exe` versions plus the latest Everything **1.4
  stable** and **1.5 Beta** releases, with update buttons and confirmation for Everything
  updates.
- **Managed es.exe updates** (`update-es` / `reset-es`): downloads the latest official
  `voidtools/ES` release for the current CPU architecture from GitHub, verifies the asset digest
  when present, extracts `es.exe`, checks the new binary's `-version` output, and atomically
  installs it at `%LOCALAPPDATA%\dsh-everything-mcp\bin\es.exe`. The Host and MCP server now
  prefer that managed copy over the bundled `server/bin/es.exe` without modifying the plugin
  package; **Restore bundled es.exe** removes it. `EVERYTHING_ES_PATH` still has the highest
  priority and disables managed updates.
- **Everything updates** (`update-everything`): reads the official downloads page dynamically
  (no hard-coded versions) for stable 1.4 and Beta 1.5 releases. Stable updates use
  `winget upgrade --id voidtools.Everything` first and verify the installed file version, falling
  back to the official installer when needed; Beta updates use the official installer. Downloaded
  installers are stored in the `Updates` subfolder of the download directory, verified against the
  official `.sha256` file, and then launched for the Windows UAC prompt.
- **Shared update helpers** in `lib/`: `versions.mjs` (numeric/alpha/beta version ordering),
  `zip.mjs` (minimal in-memory ZIP extraction for the ES release archive) and
  `update-sources.mjs` (official release discovery, SHA-256 parsing, capped/timeout HTTP downloads,
  six-hour cache with single-flight and a 15-second forced-refresh floor).

### Changed

- **Status and routing**: `status` now reports `esSource` (`bundled` / `managed` / `env`) and the
  managed path (redacted for remote requests). The action bridge adds `updates`, `update-es`,
  `reset-es` and `update-everything`; `status` and `updates` remain readable remotely while all
  mutation actions still require a loopback peer and Host with no forwarding headers. Request
  payloads are passed to actions, with `channel` restricted to `stable` or `beta`.
- **MCP server** uses the managed `es.exe` automatically through the shared resolver and bumps
  `SERVER_VERSION` to 1.5.0.
- **UI dictionaries** now cover 40 update-related strings in all eight DSH built-in languages,
  including localized error messages for checksum, download, release, environment-override and
  unsupported-architecture failures. The confirm panel handles install, Everything update and
  es.exe reset with dynamic copy and focus restoration.
- **Packaging, CI and docs**: the new `lib` modules are required by `scripts/verify-pack.mjs` and
  syntax-checked in CI; README (Chinese/English), `docs/INSTALL.md`, `SECURITY.md` and the changelog
  describe the update sources, verification, managed path precedence and local-only rules.

### Fixed

- Update discovery and downloads degrade independently: a GitHub or voidtools outage leaves the
  other source usable and surfaces a per-source error instead of failing the whole check.
- A failed or mismatched es.exe update leaves the previous copy untouched, and an Everything
  installer is never launched without a matching official SHA-256 checksum.

## [1.4.0] — 2027-01-03

### Added

- **Direct environment card on the bundle's Settings tab**: a `plugins.bundle.settings`
  registration renders the card for this bundle only, above the Included components list, in
  addition to the existing DSH Settings entry and the `everything-ui` row's Configure page.
- **Settings navigation icon**: `settings.section.icon` (id `everything-search`) reuses the
  Everything mark, and each mark now gets a unique SVG gradient id so multiple cards on one page
  cannot collide.
- **Shared Host/MCP helpers** in `lib/`: `everything-paths.mjs` (bundled `es.exe`, EXE candidates,
  absolute `PATH` lookup, `Everything.exe` discovery), `system-tool.mjs` (absolute SystemRoot
  tool lookup and process-tree termination) and `text.mjs` (`firstLine`, `cleanOutput`).

### Changed

- **MCP switch guard normalises before matching**: leading `-` and `/`, case, and omitted internal
  hyphens are all handled, so `/uninstall-service`, `-uninstallservice`, `-addconfig`,
  `-createfilelist`, `-renamelist`, `-moveto` and similar switches are refused in `cli` and
  `show.options`. Query terms and `show`/filter string values beginning with `-` or `/` are also
  rejected because `es.exe` / `Everything.exe` would parse them as switches.
- **Local-only Host actions** now require a loopback TCP peer, a loopback `Host` header and no
  `X-Forwarded-For` / `Forwarded` / `X-Real-IP` header; a forged loopback `Host` from a remote
  connection is no longer enough. The reverse-proxy limitation is documented in `SECURITY.md`.
- **Downloads folder fallback**: the Windows PowerShell 5.1 reader now uses
  `[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey(...).GetValue(...)` with the valid subkey
  path, so non-ASCII profile paths and OneDrive redirection resolve correctly when `reg.exe`
  output is garbled.
- **Repeated downloads**: installer files are compared by name, size and mtime, and a successful
  winget run with an existing matching `Everything*.exe`/`.msi` in the download folder is reported
  as already downloaded instead of `download-empty`.
- **Search output budget**: when even one complete row cannot fit in 8000 characters, the result
  explains how to narrow the query/columns or export and never suggests retrying the same offset;
  truncated output with zero complete rows no longer claims there were no matches.
- **Card robustness**: silent status polling no longer clears an install/download/start error;
  Escape closes the install confirmation only while focus is inside it (or on the trigger button),
  so dialogs opened above the card keep their Escape; the confirm button is described by the UAC
  warning; every locale's `missingCustom` tells users to restart DSH after setting
  `EVERYTHING_EXE_PATH`; the module factory no longer declares a top-level `const` in the main realm.
- **Packaging and CI**: `lib/` is included in `package.json` `files`, `scripts/verify-pack.mjs` and
  CI syntax checks; the pack verifier runs a fixed `npm pack --dry-run --json` command without
  `shell: true` and no longer triggers Node's DEP0190 warning.
- **Documentation and metadata**: README/INSTALL describe the three card locations, the repository
  layout and version 1.4.0; locale metadata mentions all three entry points; `SECURITY.md`
  supports 1.4.x and describes the release/tag situation; skill references list every blocked
  switch category and the 8000-character output budget.

### Fixed

- `mcp-server` no longer returns an infinite same-offset paging hint for an oversized single row,
  and a byte-truncated capture with no complete row is reported as truncation, not as "no matches".
- Host and MCP regression suites now cover remote-socket + forged-Host mutations, forwarded
  headers, `Sec-Fetch-Site`, non-JSON content types, route registration, `/`-prefixed and
  hyphenless switches, slash-leading queries, truncated/oversized output, and the PowerShell
  fallback script.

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

[1.7.0]: https://github.com/XueyuanPang-Google/dsh-everything-mcp/releases/tag/v1.7.0
[1.6.1]: https://github.com/XueyuanPang-Google/dsh-everything-mcp/releases/tag/v1.6.1
[1.6.0]: https://github.com/XueyuanPang-Google/dsh-everything-mcp/releases/tag/v1.6.0
[1.5.0]: https://github.com/XueyuanPang-Google/dsh-everything-mcp/releases/tag/v1.5.0
[1.4.0]: https://github.com/XueyuanPang-Google/dsh-everything-mcp/releases/tag/v1.4.0
[1.3.0]: https://github.com/XueyuanPang-Google/dsh-everything-mcp/releases/tag/v1.3.0
[1.2.0]: https://github.com/XueyuanPang-Google/dsh-everything-mcp/commits/main
