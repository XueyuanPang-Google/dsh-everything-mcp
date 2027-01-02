<div align="center">

<img src="assets/hero.svg" width="100%" alt="Everything Search for DeepSeek Harness" />

# Everything Search <sub>for DeepSeek Harness</sub>

**Bring the Windows Everything filename index into DeepSeek Harness.**<br/>
Whole-disk lookup · paths and metadata · native Everything syntax · no directory walks

[![DSH](https://img.shields.io/badge/DSH-%5E0.4.1--alpha.2-4B32C3?style=for-the-badge)](#requirements)
[![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6?style=for-the-badge&logo=windows11&logoColor=white)](#requirements)
[![MCP](https://img.shields.io/badge/MCP-6%20tools-F97316?style=for-the-badge)](#-tools)
[![License](https://img.shields.io/badge/license-MIT-2ea043?style=for-the-badge)](LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/XueyuanPang-Google/dsh-everything-mcp/ci.yml?branch=main&style=for-the-badge&label=CI&logo=githubactions&logoColor=white)](https://github.com/XueyuanPang-Google/dsh-everything-mcp/actions/workflows/ci.yml)
[![Stars](https://img.shields.io/github/stars/XueyuanPang-Google/dsh-everything-mcp?style=for-the-badge&logo=github&color=2ea043)](https://github.com/XueyuanPang-Google/dsh-everything-mcp/stargazers)

<br/>

[简体中文](README.md) · **English**

[✨ Highlights](#-highlights) · [🧰 Tools](#-tools) · [🏗️ How it works](#-how-it-works) · [📦 Install](#-install) · [🔍 Query syntax](#-query-syntax) · [🛠️ Development and tests](#-development-and-tests) · [🚑 Troubleshooting](#-troubleshooting) · [📄 License](#-license-and-third-party-components)

</div>

> [!IMPORTANT]
> **Windows 10 / 11 only, and GitHub-only distribution.** The bundle ships the MCP server, the `everything-search` skill and `es.exe`, but **not Everything itself**; install and run [voidtools Everything](https://www.voidtools.com/downloads/) first. This package is **not published to npm** (`package.json` keeps `private: true`; `@local/everything-mcp` is only a local package name, and this is not an official DSH plugin). `npm install @local/everything-mcp` will not work — install it from the repository address or a local clone described below.

<p align="center">
  <img src="docs/preview.svg" width="100%" alt="Everything search — agent tool calls and search result preview" />
</p>

## ✨ Highlights

| | |
| :--- | :--- |
| ⚡ **Whole-disk lookup in milliseconds** | Queries the index Everything already maintains — no guessing root folders, no recursive `glob` or `Get-ChildItem -Recurse` disk walks. |
| 🧠 **Built for agents** | Six focused MCP tools that keep Everything's full query syntax; results carry trustworthy counts, whole-row truncation and a resumable `offset`. |
| 🛡️ **Trustworthy results with guardrails** | Distinguishes “no matches / empty index / offset past the end”; `show` and `cli` refuse install, uninstall, service, admin and USN-journal switches. |
| 🪟 **Works out of the box** | Zero npm runtime dependencies; the MCP server runs on DSH's own Node runtime; `es.exe` is bundled; non-Windows platforms skip the bundle entirely. |
| 🧩 **Built-in environment helper** | The “Everything environment” card appears directly on the **Plugins → Everything search → Settings tab**, as well as in **DSH Settings** and on the `everything-ui` component row's Configure page: status, one-click install/download through winget (falling back to the official download page when winget is missing; copying the winget install command is offered when Everything is missing and winget is available), one-click start, and links to the official site and download page. It also checks official sources and updates **es.exe** and **Everything** (1.4 stable / 1.5 Beta, with SHA-256 verification for downloaded installers). These actions work only on the machine running DSH. |

## 🧰 Tools

| Tool | What it does | Keywords |
| :--- | :--- | :--- |
| `mcp__everything__search` | Search files and folders with Everything query syntax | columns / sort / paging / regex / case / path filters |
| `mcp__everything__count` | Count matches only, optionally with their total size | no result rows transferred |
| `mcp__everything__export` | Write matches to a file | CSV · TSV · TXT · EFU · M3U · M3U8 |
| `mcp__everything__show` | Show results in the Everything window or adjust its layout | user-facing desktop actions |
| `mcp__everything__cli` | Run documented Everything.exe switches this server does not wrap | reindex · exit · session restore |
| `mcp__everything__status` | Check Everything and `es.exe` versions and availability | tells “not installed / not running / running” apart |

## 🏗️ How it works

```mermaid
flowchart LR
    A["User / Agent"] -->|"mcp__everything__*"| B["DSH MCP Client"]
    B -->|"stdio · JSON-RPC"| C["mcp-server.mjs<br/>dependency-free MCP server"]
    C -->|"es.exe"| D[("Everything<br/>search index")]
    C -->|"show / cli"| E["Everything.exe"]
    C -.->|"skill docs"| F["everything-search skill"]
    G["DSH Web UI<br/>Everything environment card"] -->|"POST /everything-mcp/actions"| H["index.js<br/>Host action bridge"]
    H -->|"winget / Everything.exe"| E
```

- `search` / `count` / `export` only query the index and **return paths and metadata, never file contents** (unless you enable content indexing in Everything yourself).
- `show` / `cli` act on the Everything window, database or index settings; the environment card's install, download and start actions also work only locally.
- The server and skill ship inside the bundle; no extra Node.js or npm packages are needed.

## 📦 Install

### Distribution

- **GitHub only**: install through `github:XueyuanPang-Google/dsh-everything-mcp` or a local clone.
- **Not on npm**: `package.json` is `private: true`, so `npm publish` is refused; `publishConfig.access = "public"` is only a placeholder for a possible future npm release, and there is no npm package to install today.
- To publish to npm in the future, remove `private`, replace the `@local` scope with your own (or an unclaimed name), set up the release process, and update this README.
- The version lives in `package.json`, `CHANGELOG.md` and the MCP server's `SERVER_VERSION` (currently **1.7.0**); git tags and GitHub Releases exist from `v1.3.0` onward, but no npm package has been published yet.

### Requirements

1. **Windows 10 / 11**;
2. [Everything](https://www.voidtools.com/downloads/) installed and running, with the target volumes indexed (by default only local fixed NTFS volumes; add removable or network locations in Everything);
3. DeepSeek Harness `^0.4.1-alpha.2` (declared in `package.json` `engines.dsh`; verified on Desktop 0.4.1-alpha.2; no separate Node.js install is needed).

### Steps

1. In DSH open **Plugins → Add plugin**;
2. Enter the repository address:

   ```text
   github:XueyuanPang-Google/dsh-everything-mcp
   ```

3. Install and enable the bundle when prompted (a newly installed bundle offers **Enable now** on the completion screen), then **open a new session** — the tool list and skill catalog are built per session.

After installation, the bundle's **Settings** tab → **Included components** lists the three rows inserted by `cordis.patch.yml`: `mcp-everything`, `everything-ui` and `skill-filesystem-everything`.

You can also clone locally and select that folder in **Add plugin**:

```powershell
git clone https://github.com/XueyuanPang-Google/dsh-everything-mcp.git
```

The profile links to that folder with `link:`, so do not delete or move it after installing. After editing or `git pull`, **disable and re-enable** the bundle in the Plugins page (or restart DSH) so the Host-side code reloads; opening a new session alone does not necessarily trigger recomposition.

### Upgrading (read this first)

- When installed through the **unpinned** address `github:XueyuanPang-Google/dsh-everything-mcp`, DSH does not treat it as an updatable Git version (only registry installs or Git specs pinned to a full 40-character commit are covered by the plugin page's update flow and `update` flag). **The plugin page therefore offers no version-update or one-click upgrade entry.**
- **How to upgrade**: remove the old bundle in **Plugins**, then add the repository address again. `serverName` stays `everything`, so tool names in existing sessions stay the same.
- For reproducible installs you can pin a full commit: `github:XueyuanPang-Google/dsh-everything-mcp#<40-character commit SHA>`. This repository is not listed in any plugin index, so day-to-day upgrades should still use remove-and-re-add (or `git pull` for a local clone, then disable/enable).
- The current version is 1.7.0; see [CHANGELOG.md](CHANGELOG.md). Keep any tool-call records in old sessions you still need (tool names do not change).

### Updating Everything and es.exe

Once Everything is installed, the card shows an **Updates** section that checks and updates both components:

- **es.exe**: downloads and verifies the latest GitHub `voidtools/ES` release. The updated `es.exe` is stored at `%LOCALAPPDATA%\dsh-everything-mcp\bin\es.exe` (the Host and MCP server prefer it automatically) without modifying files inside the plugin package, so it survives reinstalling the plugin. Use **Restore bundled es.exe** to roll back; if `EVERYTHING_ES_PATH` is set, that path always wins and the card will not override it.
- **Everything**: each check reads the official downloads page and dynamically shows the latest 1.4 stable and 1.5 Beta releases, independent of plugin releases. Stable updates go through `winget upgrade` first and fall back to the official installer when winget is missing or the upgrade did not take effect; 1.5 Beta uses the official installer. Installers are saved in the `Updates` subfolder of the download directory, verified against the official SHA-256 checksum, and then launched for the Windows UAC prompt. After installing 1.5 Beta you can also click **Switch to 1.4.x** to reinstall stable (with an explicit warning that it is an older version; downgrades skip winget and still verify the official installer).
- **Progress and cancellation**: while updating, the card shows the current phase (checking versions / downloading / verifying / installing / starting the installer / winget upgrade) and download byte counts. The download or winget phase can be cancelled; cancelling never replaces the previous files.
- **Plugin version**: the Updates section also checks this plugin's latest GitHub Release tag and offers an **Open release** link when a newer version exists. The plugin itself still needs to be reinstalled or reloaded from the Plugins page; `es.exe` and Everything keep updating independently.
- Update checks only use public official sources (GitHub Releases and voidtools.com), require no login, and do not depend on new releases of this plugin. Even if the plugin is no longer maintained, you can keep getting the latest official `es.exe` and Everything.
- **GitHub proxy**: if direct GitHub access is unreliable, set `EVERYTHING_GH_PROXY` (or `GH_PROXY`) before starting DSH to a proxy prefix, or several separated by commas, for example `https://gh-proxy.com/`; a `{url}` template is also supported. `es.exe` release discovery and ZIP downloads try the proxy first and fall back to direct access; when the GitHub API is unreachable it falls back to the release page to resolve the latest tag, and downloads still verify the digest and binary version. Choose and trust any third-party proxy yourself.
- **System proxy**: on Node 24+, set `NODE_USE_ENV_PROXY=1` together with `HTTPS_PROXY` / `HTTP_PROXY` before starting DSH so the built-in `fetch` uses the HTTP(S) proxy.
- Updates are local-only and require network access; when offline the card shows error details and keeps the official website / download page links.

### Where the “Everything environment” card lives

- **The bundle's Settings tab**: **Plugins → Everything search → Settings**, where the card appears directly above the Included components list (a `plugins.bundle.settings` registration).
- **DSH Settings**: the **Everything search** entry in the Settings sidebar (the `settings.section` and `settings.section.icon` registrations).
- **The `everything-ui` component row's Configure page**: **Plugins → Everything search → Settings tab → Included components → `everything-ui` row → Configure**. The card is registered through `settings.section`; because that row uses the same module (`@local/everything-mcp`), the row also renders it.

The card shows running status and versions, links to the official website and download page, installs or downloads Everything through winget (and can copy the winget install command when Everything is missing and winget is available), and starts Everything when it is installed but not running. Installing asks for confirmation and may raise a Windows UAC prompt; installers are saved to the `Everything` subfolder of the system Downloads folder (following OneDrive redirection — usually `%USERPROFILE%\Downloads\Everything`; the card shows the resolved path). **Install and download require winget** (otherwise only the official download page is offered), and **install, download and start are allowed only on the machine running DSH** — a remote or paired browser sees only the redacted status.

For full install, upgrade, environment-variable and troubleshooting details see [docs/INSTALL.md](docs/INSTALL.md).

### First use

In a new session call:

```text
mcp__everything__status
```

A healthy install reports versions and status, for example:

```text
everything_exe: C:\Program Files\Everything\Everything.exe
es_path: <profile>\node_modules\@local\everything-mcp\server\bin\es.exe
es_version: 1.1.0.27
everything_running: yes
everything_version: 1.5.0.1424
everything_installed: yes
```

Then search:

```text
mcp__everything__search { "query": "ext:pdf dm:last7days", "sort": "date_modified", "sort_descending": true, "max_results": 20 }
```

## 🔍 Query syntax

`query` is passed straight to Everything (full syntax in the [query syntax reference](skills/everything/references/query-syntax.md)):

| Form | Meaning |
| :--- | :--- |
| `ext:pdf;docx` | Either extension |
| `dm:last7days` | Modified in the last 7 days, rolling (`dm:today` for today) |
| `size:>100mb` | Larger than 100 MB |
| `\node_modules` | Full path contains that folder subtree |
| `!draft` | Exclude items whose name contains `draft` |
| `path:D:\projects` | Restrict to a path |

Case matching, whole words, full-path matching, regex and path filters can also be passed as tool parameters: `match_case`, `match_whole_word`, `match_path`, `regex`, `path`, `parent`, `files_only`, `folders_only`, `diacritics`. `content:` returns matches only when content indexing is enabled in Everything; by default the index holds names, paths, sizes and timestamps.

## 📊 What results look like

```text
# Everything search: report ext:pdf
# total=214 returned=50 offset=0
Filename
C:\Users\me\Documents\report.pdf
C:\Users\me\Documents\2025\annual-report.pdf
# more results available: repeat with offset=50
```

- `total` is the full match count reported by the index; `returned` is the number of rows **actually returned**;
- when the output budget (8000 characters by default) is exceeded, whole rows are dropped — never a half path — and `returned` and the paging hint always match the real content;
- an `offset` past the end is reported separately from “no matches”.

## 🔒 Security and boundaries

| Area | Notes |
| :--- | :--- |
| Read scope | By default only metadata such as names, paths, sizes and timestamps — **never file contents**; use `grep` / `read` to search contents. |
| Empty results | “Not in the current index” does not prove a file does not exist; unindexed volumes or a rebuilding index can miss files. |
| Desktop actions | `show` / `cli` affect the local Everything; confirm the impact of switches such as `-reindex` or `-exit` first. |
| Dangerous switches | Install, uninstall, service, admin/index-privilege, config, file-list, rename/copy, session-restore and USN-journal switches are refused (including `/` prefixes, omitted internal hyphens and case variants); `show.options` is filtered the same way, and query terms starting with `-` or `/` are rejected. |
| Environment card | Install/download/start go through the Host route `POST /everything-mcp/actions` (DSH `auth: 'required'`, same-origin checks, 16 KB body cap; mutations require a loopback TCP peer and Host with no proxy forwarding header); winget is invoked with fixed arguments and no shell. See [SECURITY.md](SECURITY.md). |
| Platform | Windows only; non-Windows hosts skip the bundle through `dsh.bundle.platforms` and `disabled` expressions without startup-failure noise. |

## 🛠️ Development and tests

```text
npm test        # node:test: test/mcp-server.test.mjs, test/ui.test.mjs, test/host.test.mjs, test/client.test.mjs
npm run smoke   # MCP protocol smoke test (node scripts/smoke.mjs; Everything is not required)
node --check index.js
node --check client.js
node --check server/mcp-server.mjs
```

GitHub Actions runs on `windows-latest` with a Node **22 and 24** matrix: `node --check` (index/client/server/lib), `npm test`, the protocol smoke test, a version-consistency check (`package.json` vs `SERVER_VERSION`), a SHA-256 baseline check for the bundled `es.exe` (`5101B3A6…8B342`, also checked against `THIRD_PARTY_NOTICES.md`), and `npm pack --dry-run` required-file assertions.

```text
cordis.patch.yml       # DSH bundle patch (three rows: mcp-everything / everything-ui / skill-filesystem-everything; Win32 guard)
index.js               # Host half: local action bridge POST /everything-mcp/actions (auth, same-origin, loopback-only mutations)
client.js              # DSH Web UI: settings.section + nav icon + plugins.bundle.settings (Everything environment card)
lib/                   # shared Host/MCP helpers: path discovery, system tools, process tree, text cleanup
server/mcp-server.mjs  # self-contained stdio MCP server (zero npm dependencies)
server/bin/es.exe      # bundled Everything command-line interface 1.1.0.27 (license: THIRD_PARTY_NOTICES.md)
skills/everything/     # the everything-search skill with query and CLI references
test/                  # node:test regression suites (MCP server, Host routes, client rendering, ...)
scripts/smoke.mjs      # MCP protocol smoke script
docs/                  # INSTALL.md, plugin detail documents and localized preview images
assets/hero.svg        # README banner
locale/                # plugin title, description and detail-document paths (en / zh)
LICENSE                # project MIT license
THIRD_PARTY_NOTICES.md # es.exe provenance, SHA-256 and the full voidtools license text
CHANGELOG.md           # release history
SECURITY.md            # vulnerability reporting and security model
.gitattributes         # LF for text, binary protection for assets
.github/workflows/ci.yml # CI workflow
```

`test/`, `.github/` and `.gitattributes` are not part of the published package (`npm pack` omits them); the installed contents are defined by `files` in `package.json`.

## 🚑 Troubleshooting

| Symptom | Fix |
| :--- | :--- |
| `everything_installed: no` | Install Everything from <https://www.voidtools.com/downloads/>, start it once, then retry; set `EVERYTHING_EXE_PATH` for a custom folder. |
| `everything_running: no` | Start it with `mcp__everything__cli` and `args: ["-startup"]`, or open Everything from the Start menu. |
| Tools missing after install | Make sure the bundle is enabled and open a new session. |
| The card says the Host plugin is still an older version (`host-outdated` / `invalid-action`) | The browser client is newer than the Host code. Disable and re-enable **Everything search** in **Plugins** (or restart DSH), refresh the page and try again; reinstalling is not required. |
| No “Update” / upgrade button on the plugin page | Unpinned GitHub installs are not eligible for the plugin page's update flow; remove the old bundle and add the repository address again, or `git pull` a local clone and disable/enable it. |
| No install/download button in the environment card | winget is missing on this machine, or you are viewing from a remote/paired browser; use the official download page, or open DSH locally on the machine running it. |
| Removable disks or network locations not found | Add the volume or folder to Everything's index options. |
| `es.exe failed with IPC error` | Everything is not running; start it and retry. |
| `Cannot find module ... mcp-server.mjs` | Reinstall through the plugin system instead of moving files by hand. |
| Unexpected package or `es.exe` path | Set `EVERYTHING_ES_PATH` to a valid `es.exe` and restart DSH. |

## 📄 License and third-party components

- **This project**: MIT License, copyright XueyuanPang-Google; full text in [LICENSE](LICENSE).
- **Bundled `server/bin/es.exe`**: voidtools Everything Command Line Interface **1.1.0.27**, redistributed unmodified and **not covered by the project's MIT license**. Its provenance (the official `ES-1.1.0.27.zip`), SHA-256 (`5101B3A6D9542DE378E077F4B8C66C4E608D3BFF088092427749B65FBB18B342`) and the full voidtools license text (Everything + PCRE) are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Keep that file when redistributing.
- **Everything itself** is not included; install it from voidtools. This project is not affiliated with or endorsed by voidtools or DeepSeek.
- Security and supported versions: [SECURITY.md](SECURITY.md).

## 🙏 Acknowledgements

- [voidtools Everything](https://www.voidtools.com/) provides the index and command-line interface; `es.exe` is bundled unmodified — see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for attribution and licensing.
- This project is not affiliated with or endorsed by DeepSeek or voidtools.

## 🏷️ Maintainer notes: suggested GitHub topics

The repository has no GitHub topics set yet; consider adding these under **Settings → Topics** to match `keywords` in `package.json`:

`deepseek-harness` · `dsh-plugin` · `dsh-bundle` · `everything-search` · `voidtools` · `file-search` · `windows` · `mcp` · `mcp-server`

Distribution remains GitHub-only (`private: true`, not on npm). To publish to npm or a plugin market, first add release notes to `CHANGELOG.md`, remove `private`, switch to your own scope, and update the install instructions in this README.

<div align="center">

**If this plugin helps you, consider giving it a ⭐ Star!**

</div>
