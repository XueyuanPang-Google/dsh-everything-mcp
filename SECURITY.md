# Security policy

## Supported versions

| Version | Supported |
| --- | --- |
| 1.7.x (current) | Yes — security fixes land on `main` and in the next release |
| 1.6.x and earlier | No |

The version is declared in `package.json` and mirrored in `CHANGELOG.md` and the MCP server's
`SERVER_VERSION`. Tagged GitHub Releases exist from `v1.3.0` onward; install the latest release
(or the latest commit of `main`) for fixes.

## Reporting a vulnerability

Please **do not** open a public issue for a suspected vulnerability. Use GitHub's private
vulnerability reporting for this repository:

<https://github.com/XueyuanPang-Google/dsh-everything-mcp/security/advisories/new>

(**Security** tab → **Report a vulnerability**). Include:

- the affected version or commit, and your Windows and DeepSeek Harness versions;
- steps to reproduce, the impact, and any proof of concept you are comfortable sharing;
- a suggested fix if you have one.

Do not include personal data, access tokens or other secrets in a report. This is a volunteer
project without a bug bounty or a guaranteed response time; the maintainer will acknowledge a
report as soon as practical and coordinate disclosure with you.

## Scope and security model

- **Local only.** The bundle runs inside DeepSeek Harness on Windows. The MCP server is a stdio
  JSON-RPC process with no network listener, no third-party npm dependencies, and it launches
  `es.exe` / `Everything.exe` with fixed arguments through `child_process.spawn` (no shell).
- **Action bridge.** `index.js` registers one exact route, `POST /everything-mcp/actions`, on the
  Harness web server with `auth: 'required'`. Bodies must be JSON (`application/json`), are capped
  at 16 KB, and only the actions `status`, `install`, `download` and `start` exist. A present
  `Origin` must match `Host`, and `Sec-Fetch-Site: cross-site` is rejected.
- **Local-only mutations.** `install`, `download` and `start` are refused unless the TCP peer
  address is loopback, the `Host` header names a loopback authority (`localhost`, `127.0.0.0/8`,
  `[::1]`) and no proxy forwarding header (`X-Forwarded-For`, `Forwarded`, `X-Real-IP`) is present.
  A loopback `Host` alone is never trusted. Non-local `status` responses are redacted: executable
  paths, the download folder, winget path and error detail are removed. Remote or paired browsers
  cannot trigger installs, downloads or starts. A reverse proxy running on the same machine that
  rewrites the peer and Host to loopback is indistinguishable from a local client; do not expose
  DSH through such a proxy when local-only mutations must be enforced.
- **Official updates.** Update discovery reads only the public GitHub API for
  `voidtools/ES`, this plugin's own releases, and the official
  <https://www.voidtools.com/downloads/> page; release metadata is cached for six hours. The plugin
  row is informational only (latest version and a release link); the plugin never self-installs. `update-es` downloads the matching-architecture release ZIP, verifies the
  GitHub asset SHA-256 digest when provided, extracts `es.exe` in memory, runs the candidate with
  `-version` and only replaces the managed copy at
  `%LOCALAPPDATA%\dsh-everything-mcp\bin\es.exe` after the reported version matches. The plugin
  package is never modified. `update-everything` accepts only the channels `stable` and `beta`;
  the beta/fallback installer path requires the official `.sha256` file to match before the
  installer is launched, and stable updates prefer `winget upgrade`. An explicit `allowDowngrade`
  request may switch to an older official catalog version (for example 1.5 Beta back to 1.4 stable),
  but it skips winget and still requires the official installer SHA-256. `update-progress` is
  read-only and remotely readable; all update/cancel mutations are local-only and require no
  client-supplied URLs or paths. `cancel-update` aborts the active download or terminates the
  active winget process tree. An optional GitHub proxy configured through
  `EVERYTHING_GH_PROXY` / `GH_PROXY` is opt-in and therefore trusted for the GitHub metadata and
  `es.exe` archive it serves; the Host still verifies the release digest when present, checks the
  candidate's `-version` output, and refuses Everything installers unless the official
  voidtools.com SHA-256 matches. Standard `HTTPS_PROXY` / `HTTP_PROXY` support relies on Node's
  `NODE_USE_ENV_PROXY=1` startup switch and is equally opt-in.
- **Winget.** Install and download invoke `winget` with fixed arguments for
  `voidtools.Everything` from the official `winget` source, after an in-UI confirmation for
  installs. They do not use a shell and do not accept user-supplied command arguments.
- **Tools with desktop side effects.** `mcp__everything__show` and `mcp__everything__cli` act on
  the local desktop and Everything database. Installation, uninstall, service, admin, config,
  file-list, rename/move/copy, session-restore and USN-journal switches are rejected for both,
  whether written with `-`, `/`, omitted internal hyphens or mixed case; `show.options` is checked
  by the same filter. Search, count and export queries also reject terms beginning with `-` or `/`
  because `es.exe` would parse them as switches.
- **Bundled binary.** `server/bin/es.exe` is voidtools' Everything Command Line Interface
  1.1.0.27, unmodified. Its provenance, license text and SHA-256
  (`5101B3A6D9542DE378E077F4B8C66C4E608D3BFF088092427749B65FBB18B342`) are recorded in
  [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). CI fails if the hash changes from that
  baseline; any intentional update must update the notice, the baseline and the release notes.
- **Distribution.** The package is `private` and is not published to npm; it is installed from
  this GitHub repository. There are no runtime npm dependencies, so the plugin adds no
  third-party Node packages to a profile.

## Out of scope

- Vulnerabilities in DeepSeek Harness itself — report them to its maintainers.
- Vulnerabilities in Everything or `es.exe` — report them to voidtools; this project only
  redistributes the official `es.exe` unmodified.
- Findings that require an attacker who can already execute code as the user, modify the user's
  DSH profile or files, or control the local Everything installation.
