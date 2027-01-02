# Everything search — install on another PC

`@local/everything-mcp` is a DeepSeek Harness bundle (current version **1.7.0**). It adds six
`mcp__everything__*` tools (`search`, `count`, `export`, `show`, `cli`, `status`) and the
`everything-search` skill, all backed by the Everything index on the local machine.

**Distribution: GitHub only.** The package is `private: true` and is not published to npm;
`@local/everything-mcp` is a local package name, not an npm package. Install it from the
repository address or a local clone as described below. It is not an official DSH plugin and is
not affiliated with voidtools or DeepSeek.

## Requirements

- **Windows 10 or 11.** Everything is a Windows program; this bundle does nothing on other systems.
- **Everything installed and running** — <https://www.voidtools.com>. The tools talk to it through its
  command-line interface. Use `mcp__everything__cli` with `args: ["-startup"]` if it is not running.
- **DeepSeek Harness** `^0.4.1-alpha.2` (developed and verified against 0.4.1-alpha.2). No Node.js install
  is needed: the MCP server runs on the same runtime that hosts the Harness, and `es.exe` is bundled.
- The volume you search must be indexed by Everything. The index stores names, sizes and dates — not
  file contents by default.

## Install

The plugin is distributed as a DeepSeek Harness bundle from
<https://github.com/XueyuanPang-Google/dsh-everything-mcp>. The patch contains **no absolute paths**,
so the same source works on every Windows PC.

### From the repository address

1. In DeepSeek Harness open **Plugins**, choose **Add plugin**, and enter:

   ```
   github:XueyuanPang-Google/dsh-everything-mcp
   ```

2. Install it and enable **Everything search** when prompted (a new installation offers
   **Enable now**). The bundle's **Settings** tab → **Included components** then lists the three
   rows inserted by `cordis.patch.yml`: `mcp-everything`, `everything-ui` and
   `skill-filesystem-everything`. They are rows of this bundle, not separate plugins in the Plugins
   list.
3. Open a **new session** — the tool list and the skill catalog are built per session.

### From a local clone

```powershell
git clone https://github.com/XueyuanPang-Google/dsh-everything-mcp.git
```

Pick that folder in **Add plugin**. The profile links to the folder (`link:`), so do not delete or
move it after installing. After editing files or running `git pull`, disable and re-enable the
bundle in the Plugins page (or restart DSH) so the Host-side code reloads; opening a new session
alone does not necessarily recompose the profile. Client-side (`client.js`) changes follow the
browser's module reload when it is available.

### Upgrade and removal

- **Upgrade an unpinned GitHub install:** the address `github:XueyuanPang-Google/dsh-everything-mcp`
  is not pinned to a commit, so DSH does not mark it as updatable (only registry installs or Git
  specs pinned to a full 40-character commit are eligible for the plugin page's update flow). The
  plugin page shows **no version-update / one-click upgrade entry** for it. Remove the bundle in
  **Plugins**, then add the repository address again. `serverName` stays `everything`, so tool
  names in session history stay the same.
- **Pinning a commit:** `github:XueyuanPang-Google/dsh-everything-mcp#<40-character commit SHA>`
  gives a reproducible install and is the form DSH can treat as a Git version, but this repository
  is not listed in any plugin index, so routine upgrades should still remove and re-add (or
  `git pull` a local clone, then disable/enable the bundle).
- **Remove:** disable or remove the bundle in **Plugins**. The tools, the skill, the UI card and the
  rows in `cordis.patch.yml` disappear. Nothing else on the PC is touched: Everything itself,
  an Everything installed through winget, and installers downloaded to the system Downloads folder's
  `Everything` subfolder are left as they are.
- Release notes live in [CHANGELOG.md](../CHANGELOG.md); the version is recorded in `package.json`,
  `CHANGELOG.md` and the MCP server's `SERVER_VERSION`.

## Verify

In a new session, call `mcp__everything__status`. A healthy install answers with the Everything and
`es.exe` versions, for example:

```
everything_exe: C:\Program Files\Everything\Everything.exe
es_path: <profile>\node_modules\@local\everything-mcp\server\bin\es.exe
es_version: 1.1.0.27
everything_running: yes
everything_version: 1.5.0.1424
everything_installed: yes
```

For a repository-address install, `es_path` resolves under the profile's
`node_modules\@local\everything-mcp`; for a local clone it points at the linked folder.

### The “Everything environment” card

The card appears in three places (same component, never twice on one page):

1. **The bundle's Settings tab** — open **Plugins → Everything search → Settings**; the card is
   rendered directly above the Included components list through `plugins.bundle.settings`.
2. **DSH Settings** — the **Everything search** entry in the Settings sidebar, registered through
   `settings.section` with its own `settings.section.icon`.
3. **The `everything-ui` component row's Configure page** — open **Plugins → Everything search →
   Settings tab → Included components → `everything-ui` → Configure**. Because that row uses the
   same module (`@local/everything-mcp`), it also renders the section.

The card shows live status and versions, links to the official website and download page, offers
one-click install or download through winget (plus a button to copy the winget install command when
Everything is missing and winget is available), and a start button when Everything is installed but
not running. Installing asks for confirmation and may raise a UAC prompt; installers are saved to
the `Everything` subfolder of the system Downloads folder, which follows OneDrive/folder redirection
(usually `%USERPROFILE%\Downloads\Everything`; the card shows the resolved path). **Install and download require winget** — without winget only the official
download page is offered. **Install, download and start work only on the machine running DSH**; a
remote or paired browser receives only the redacted status and cannot run those actions. These
actions are served by the Host route `POST /everything-mcp/actions` (authenticated by DSH, same-origin
checked, 16 KB body limit); see [SECURITY.md](../SECURITY.md).

### Updating Everything and es.exe

When Everything is installed, the card shows an **Updates** section with a **Check for updates**
button and two rows:

- **es.exe** — current version, latest official GitHub `voidtools/ES` release, and where the
  active copy comes from (`bundled`, `managed`, or `EVERYTHING_ES_PATH`). Updating downloads the
  matching architecture ZIP, verifies the release digest when GitHub provides one, extracts
  `es.exe`, runs the new binary with `-version` to confirm its version, and only then atomically
  installs it at `%LOCALAPPDATA%\dsh-everything-mcp\bin\es.exe`. The plugin package is never
  modified, the update survives plugin reinstalls, and both the Host and MCP server pick it up on
  the next call. **Restore bundled es.exe** deletes the managed copy and falls back to the bundled
  one. If `EVERYTHING_ES_PATH` is set, that path wins and the card will not override it.
- **Everything** — current installed version (running version, or the executable's file version
  when stopped), plus the latest **1.4 stable** and **1.5 Beta** releases read dynamically from
  <https://www.voidtools.com/downloads/>. For stable updates the Host first tries
  `winget upgrade --id voidtools.Everything`; if winget is missing or the installed file version
  did not reach the target, it falls back to the official installer. Beta updates always use the
  official installer. Installers are downloaded to the `Updates` subfolder of the download
  directory, verified against the official `.sha256` file, and launched for the Windows UAC
  prompt; Everything may restart. After installing 1.5 Beta, **Switch to 1.4.x** reinstalls stable
  with an explicit downgrade warning; downgrades skip winget and still verify the official
  installer.
- **Progress and cancellation** — while an update runs, the card polls `update-progress` and shows
  the current phase (checking, downloading, verifying, installing, winget, launching) plus
  downloaded/total bytes. **Cancel update** calls `cancel-update`, which aborts the download or
  terminates the winget process tree; cancelling leaves the previous files untouched.
- **Plugin version** — the update check also reads this plugin's latest GitHub Release tag. When a
  newer version exists, the Plugin row shows the version and an **Open release** link. The plugin
  itself still needs to be reinstalled/reloaded from Plugins; `es.exe` and Everything keep updating
  independently.

Update checks use only public official sources (GitHub Releases and voidtools.com), require no
login, and cache release metadata for six hours (the check button forces a refresh after 15
seconds). Because no version numbers are hard-coded, the card can keep finding new releases even
if this plugin receives no further updates. Update actions are local-only; remote or paired
browsers can still see the version information but cannot start an update.

Then call `mcp__everything__search` with a query such as `ext:pdf` — a list of full paths
should come back. The `everything-search` skill should be listed in the session's skill catalog.

## Environment variables

- `EVERYTHING_EXE_PATH` — full path to `Everything.exe` when it is installed in a custom folder.
  When unset, the server and the card try `C:\Program Files\Everything\Everything.exe`,
  `C:\Program Files (x86)\Everything\Everything.exe`, then `PATH`.
- `EVERYTHING_ES_PATH` — path to a different `es.exe`; highest priority. When unset, the
  managed copy at `%LOCALAPPDATA%\dsh-everything-mcp\bin\es.exe` is used if present, otherwise the
  bundled `server/bin/es.exe`. Both the MCP server and the Host card honour it.
- `EVERYTHING_GH_PROXY` (or `GH_PROXY`) — optional GitHub proxy prefix (or comma-separated
  prefixes) used for `es.exe` release discovery and ZIP downloads, e.g. `https://gh-proxy.com/`.
  A prefix may contain `{url}` as a template; otherwise the full original URL is appended. The
  proxy is tried first and direct GitHub access is the fallback. If the GitHub API is unreachable,
  the latest tag is read from the release page instead. Third-party proxies are opt-in; only use
  ones you trust. Downloads still verify the release digest (when available) and the binary's
  `-version` output.
- **System HTTP(S) proxy** — the Host uses Node's built-in `fetch`. On Node 24+, set
  `NODE_USE_ENV_PROXY=1` together with `HTTPS_PROXY` / `HTTP_PROXY` before starting DSH; Node's
  fetch does not read proxy variables automatically without that switch. `NO_PROXY` is honoured by
  Node's environment proxy support.

Set these in the environment of the DSH process before starting it (for example as a Windows user
environment variable, or in the script or shell that launches DSH), then restart DSH.

## Troubleshooting

- **Tools missing after install:** the bundle is installed but disabled, or the session is old. Enable
  it in **Plugins** and open a new session.
- **The card says the Host plugin is still an older version (`host-outdated` / `invalid-action`):**
  the browser client is newer than the Host code. Disable and re-enable **Everything search** in
  **Plugins** (or restart DSH), refresh the page and try again; reinstalling is not required.
- **Everything is not installed:** the plugin ships `es.exe` but not Everything itself.
  `mcp__everything__status` reports `everything_installed: no` and an `install_hint`. Download and
  install Everything from <https://www.voidtools.com/downloads/>, start it once, then retry. If it is
  installed in a custom folder, set `EVERYTHING_EXE_PATH`.
- **`es.exe failed with IPC error` / `everything_running: no`:** Everything is not running. Start it
  (`mcp__everything__cli`, `args: ["-startup"]`) or launch it normally, then retry.
- **Everything lives somewhere unusual:** set `EVERYTHING_EXE_PATH` to the full path of
  `Everything.exe`, or `EVERYTHING_ES_PATH` to a different `es.exe`, as described above.
- **No “Update” / upgrade button on the plugin page:** expected for an unpinned GitHub install.
  Remove the bundle and add the repository address again (or `git pull` a local clone and
  disable/enable it).
- **The environment card has no install/download button:** winget is missing on that machine, or you
  are viewing DSH from a remote/paired browser. Use the official download page, or open DSH on the
  machine running it.
- **`Cannot find module ... mcp-server.mjs`:** the package is not at
  `<profile>\node_modules\@local\everything-mcp`. Reinstall it from the repository address instead of
  copying files by hand.
- **`es.exe was not found`:** reinstall the plugin, or set `EVERYTHING_ES_PATH` to a valid `es.exe`.

## What is inside

The package includes the following files (`test/`, `.github/` and `.gitattributes` are repository-only
and are not part of the `npm pack` output):

| Path | Purpose |
|---|---|
| `package.json` | Bundle manifest: name `@local/everything-mcp`, version 1.7.0, `private: true`, MIT license, exports, `files`, `dsh.bundle` and `dsh.client` declarations |
| `cordis.patch.yml` | Loader rows: `mcp-everything` (MCP client), `everything-ui` (Host + Client UI bundle row) and `skill-filesystem-everything` (skill directory provider); Win32-only guard |
| `index.js` | Host action bridge: `POST /everything-mcp/actions` for status, winget install/download and start, with auth, same-origin and loopback-only mutation checks |
| `client.js` | DSH Web UI: the “Everything environment” card via `plugins.bundle.settings`, `settings.section` and its `settings.section.icon` |
| `lib/` | Shared Host/MCP helpers: Everything/es.exe path discovery (including managed updates), safe system-tool lookup, process-tree termination, text cleanup, version comparison, ZIP extraction and official update-source checks |
| `server/mcp-server.mjs` | Self-contained stdio MCP server (no npm dependencies), version 1.7.0 |
| `server/bin/es.exe` | Everything command-line interface 1.1.0.27, bundled unmodified |
| `skills/everything/` | The `everything-search` skill and its query-syntax / command-line references |
| `locale/en.json`, `locale/zh.json` | Plugin title, description and detail-document path |
| `icon.svg` | Plugin icon |
| `docs/DETAIL.md`, `docs/DETAIL.zh.md` | Plugin detail documents (English / Chinese), each pointing at its preview image |
| `docs/preview.svg`, `docs/preview.zh.svg` | Detail preview artwork (English / Chinese) |
| `docs/INSTALL.md` | This document |
| `assets/hero.svg` | README hero banner |
| `README.md`, `README.en.md`, `CHANGELOG.md`, `SECURITY.md` | Project documentation, release history and security policy |
| `scripts/smoke.mjs` | MCP protocol smoke script (`node scripts/smoke.mjs`) |
| `LICENSE` | MIT license for this project (copyright XueyuanPang-Google) |
| `THIRD_PARTY_NOTICES.md` | Provenance, SHA-256, license text and attribution for the bundled `es.exe` |

## License

- **This project** is licensed under the MIT License; see [LICENSE](../LICENSE). Copyright
  XueyuanPang-Google.
- **`server/bin/es.exe`** is voidtools Everything Command Line Interface **1.1.0.27**, redistributed
  unmodified and **not covered by the project's MIT license**. It comes from the official
  `https://www.voidtools.com/ES-1.1.0.27.zip` archive (linked from the official Command Line
  Interface page); the bundled binary's SHA-256 is
  `5101B3A6D9542DE378E077F4B8C66C4E608D3BFF088092427749B65FBB18B342` and is byte-identical to the
  `es.exe` inside that archive. The full voidtools license text (Everything license +
  Perl-Compatible Regular Expressions license) is reproduced in
  [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md). Keep that notice when you redistribute this
  package. CI compares the binary against this SHA-256 baseline.
- **Everything itself** is not included in this package. Install it separately from voidtools; the
  Everything license also applies to your use of that program.

---

# Everything 搜索 — 在另一台电脑上安装

`@local/everything-mcp` 是一个 DeepSeek Harness 扩展包（当前版本 **1.7.0**），提供六个
`mcp__everything__*` 工具（`search`、`count`、`export`、`show`、`cli`、`status`）以及
`everything-search` 技能，全部基于本机的 Everything 索引。

**分发方式：仅 GitHub。** 本包为 `private: true`，没有发布到 npm；`@local/everything-mcp` 只是本地
包名，不是 npm 包。请按下面的仓库地址或本地克隆安装。它不是 DSH 官方插件，也与 voidtools、DeepSeek
没有隶属或背书关系。

## 环境要求

- **Windows 10/11**：Everything 是 Windows 程序，其他系统上该扩展不生效。
- **已安装并正在运行 Everything**：<https://www.voidtools.com>。工具通过其命令行接口工作；若未运行，
  可用 `mcp__everything__cli` 加 `args: ["-startup"]` 启动。
- **DeepSeek Harness** `^0.4.1-alpha.2`（在 0.4.1-alpha.2 上开发并验证）。无需另外安装 Node.js：MCP 服务运行在
  Harness 自身的运行时上，`es.exe` 已随包附带。
- 需要搜索的磁盘已被 Everything 索引。索引默认只含名称、大小和日期，不含文件内容。

## 安装

插件以 DeepSeek Harness bundle 的形式发布在
<https://github.com/XueyuanPang-Google/dsh-everything-mcp>，其中的 patch 不含任何绝对路径，同一份源码
可在任意 Windows 电脑上使用。

### 通过仓库地址安装

1. 打开 DeepSeek Harness 的 **插件（Plugins）** 页面，点击 **添加插件（Add plugin）**，填入：

   ```
   github:XueyuanPang-Google/dsh-everything-mcp
   ```

2. 按提示安装并在需要时启用 **Everything 搜索**（新装的扩展包可在完成界面选择**立即启用**）。随后扩展包的
   **设置**标签页 → **包含的组件** 会列出 `cordis.patch.yml` 插入的三行：`mcp-everything`、
   `everything-ui`、`skill-filesystem-everything`。它们是本扩展包的行，不会作为独立插件出现在插件列表里。
3. 打开一个 **新会话**：工具列表和技能目录是按会话生成的。

### 通过本地克隆安装

```powershell
git clone https://github.com/XueyuanPang-Google/dsh-everything-mcp.git
```

在 **添加插件** 中选中该目录。档案会以 `link:` 链接到该目录，安装后请不要删除或移动它。修改文件或
执行 `git pull` 后，请在插件页把该扩展**停用再启用**（或重启 DSH），让 Host 侧代码重新加载；仅新开
会话不一定触发 profile 重组。客户端（`client.js`）变更在浏览器支持模块重载时会随之更新。

### 升级与卸载

- **升级未固定 commit 的 GitHub 安装：** 地址 `github:XueyuanPang-Google/dsh-everything-mcp` 没有固定
  commit，DSH 不会把它标记为可更新版本（只有注册表安装，或固定到完整 40 位 commit 的 Git spec 才参与
  插件页的更新流程），因此插件页**不会出现版本更新或一键升级入口**。请在 **插件** 页移除旧包，再重新
  添加一次仓库地址；`serverName` 仍是 `everything`，历史会话中的工具名保持不变。
- **固定 commit：** `github:XueyuanPang-Google/dsh-everything-mcp#<40 位 commit SHA>` 可用于可复现安装，
  也是 DSH 能识别为 Git 版本的形式；但本仓库不在任何插件索引中，日常升级仍建议移除后重装（或本地克隆后
  `git pull`，再停用/启用扩展包）。
- **卸载：** 在 **插件** 中禁用或移除该扩展包。工具、技能、界面卡片以及 `cordis.patch.yml` 中的行都会消失；
  不会改动其他内容：Everything 本体、通过 winget 安装的 Everything，以及下载到系统「下载」文件夹下 Everything
  子目录的安装包都会保留。
- 版本变更见 [CHANGELOG.md](../CHANGELOG.md)；版本号同时记录在 `package.json`、`CHANGELOG.md` 与 MCP 服务的
  `SERVER_VERSION` 中。

## 验证

在新会话中调用 `mcp__everything__status`，正常时返回 Everything 与 `es.exe` 版本，例如：

```
everything_exe: C:\Program Files\Everything\Everything.exe
es_path: <档案>\node_modules\@local\everything-mcp\server\bin\es.exe
es_version: 1.1.0.27
everything_running: yes
everything_version: 1.5.0.1424
everything_installed: yes
```

通过仓库地址安装时，`es_path` 位于档案的 `node_modules\@local\everything-mcp` 下；通过本地克隆安装时，它
会指向被链接的目录。

### 「Everything 环境」卡片的位置

卡片出现在三处（同一组件，不会在同一页面重复渲染）：

1. **扩展包的「设置」标签页** — 打开 **插件 → Everything 搜索 →「设置」**，卡片通过
   `plugins.bundle.settings` 直接显示在「包含的组件」列表上方。
2. **DSH 设置页** — 设置侧栏的 **Everything 搜索**，通过 `settings.section` 注册，并带有自己的
   `settings.section.icon` 导航图标。
3. **`everything-ui` 组件行的「配置」页** — 打开 **插件 → Everything 搜索 →「设置」标签页 →
   「包含的组件」→ `everything-ui` →「配置」**。该行与注册卡片的模块同为 `@local/everything-mcp`，因此也由这一行渲染。

卡片显示实时状态与版本、官网和官网下载页链接、通过 winget 的一键安装或下载（未安装且本机有 winget 时还可复制
winget 安装命令），以及 Everything 已安装但未运行时的启动按钮。安装前会请求确认，并可能弹出 UAC 提示；安装包保存到
系统「下载」文件夹下的 Everything 子目录（跟随 OneDrive/文件夹重定向；通常为 `%USERPROFILE%\Downloads\Everything`，
以卡片显示的路径为准）。**安装与下载依赖 winget**，
没有 winget 时只能打开官网下载页；**安装、下载和启动只允许在运行 DSH 的本机执行**，远程或配对浏览器只能看到
脱敏后的状态，不能执行这些操作。这些操作由 Host 路由 `POST /everything-mcp/actions` 提供（经 DSH 鉴权、同源
校验、16 KB 请求体上限）；详见 [SECURITY.md](../SECURITY.md)。

### 更新 Everything 与 es.exe

Everything 已安装后，卡片会显示「版本更新」区块，包含「检查更新」按钮和两行：

- **es.exe** — 显示当前版本、GitHub `voidtools/ES` 最新官方版本，以及当前副本的来源（`bundled`、
  `managed` 或 `EVERYTHING_ES_PATH`）。更新时会下载对应架构的 ZIP，在 GitHub 提供 digest 时校验
  摘要，解压 `es.exe`，先用 `-version` 确认新文件版本，再原子替换到
  `%LOCALAPPDATA%\dsh-everything-mcp\bin\es.exe`。不会修改插件包内文件，重装插件后仍保留，Host
  与 MCP 服务会在下一次调用时自动使用它。「恢复内置 es.exe」会删除托管副本并回退到插件自带版本。
  若设置了 `EVERYTHING_ES_PATH`，该路径始终优先，卡片不会覆盖它。
- **Everything** — 显示当前安装版本（运行中取运行版本，未运行时读取 exe 文件版本），以及从
  <https://www.voidtools.com/downloads/> 动态读取的最新 **1.4 稳定版** 与 **1.5 Beta**。稳定版优先
  执行 `winget upgrade --id voidtools.Everything`；winget 不可用或安装后的文件版本未达到目标时，回退到
  官方安装包。Beta 始终使用官方安装包。安装包下载到下载目录的 `Updates` 子目录，校验官网 `.sha256`
  后启动安装程序，由 Windows UAC 提示确认；Everything 可能会重启。安装 1.5 Beta 后可通过「切换到 1.4.x」
  重新安装稳定版（会明确提示这是较旧版本）；降级不走 winget，仍使用并校验官方安装包。
- **进度与取消** — 更新期间卡片会轮询 `update-progress`，显示当前阶段（检查、下载、校验、安装、winget、
  启动安装程序）和已下载/总字节数。「取消更新」调用 `cancel-update`，中止下载或终止 winget 进程树；取消不会
  改动原有文件。
- **插件版本** — 更新检查同时读取本插件最新的 GitHub Release tag；有新版时插件行会显示版本和「打开 Release」
  链接。插件自身仍需在「插件」页重新安装或重新加载；`es.exe` 与 Everything 继续独立更新。

更新检查只访问公开的官方来源（GitHub Releases 与 voidtools.com），不需要登录；版本元数据缓存 6 小时
（点击「检查更新」在 15 秒后可强制刷新）。由于没有写死版本号，即使本插件不再发版，卡片仍能发现新的
官方版本。更新操作仅限本机；远程或配对浏览器仍能看到版本信息，但不能启动更新。

再调用 `mcp__everything__search` 搜索 `ext:pdf` 之类的条件，应返回带完整路径的结果列表，并且技能目录中
能看到 `everything-search`。

## 环境变量

- `EVERYTHING_EXE_PATH` — Everything 装在自定义目录时指向 `Everything.exe` 的完整路径。未设置时，服务端和
  卡片会依次尝试 `C:\Program Files\Everything\Everything.exe`、`C:\Program Files (x86)\Everything\Everything.exe`，
  然后查找 `PATH`。
- `EVERYTHING_ES_PATH` — 指定另一个 `es.exe`，优先级最高。未设置时优先使用托管副本
  `%LOCALAPPDATA%\dsh-everything-mcp\bin\es.exe`（若存在），否则使用随包的 `server/bin/es.exe`。
  MCP 服务与 Host 卡片都遵守该变量。
- `EVERYTHING_GH_PROXY`（或 `GH_PROXY`）— 可选的 GitHub 代理前缀（多个用逗号分隔），用于 `es.exe`
  版本查询与 ZIP 下载，例如 `https://gh-proxy.com/`。前缀可含 `{url}` 模板，否则会直接拼接完整原 URL。
  配置后优先走代理，失败自动回退直连；GitHub API 不可用时会从 release 页面解析最新 tag。第三方代理
  属于 opt-in，请只使用你信任的服务；下载仍会校验 release digest（若提供）以及二进制 `-version` 输出。
- **系统 HTTP(S) 代理** — Host 使用 Node 内置 `fetch`。Node 24+ 需在启动 DSH 前同时设置
  `NODE_USE_ENV_PROXY=1` 与 `HTTPS_PROXY` / `HTTP_PROXY`；没有该开关时 Node 的 fetch 不会自动读取代理
  变量。Node 的环境代理支持同样遵守 `NO_PROXY`。

请在启动 DSH 之前把变量设置到 DSH 进程的环境中（例如设为 Windows 用户环境变量，或在启动 DSH 的脚本/终端里
设置），然后重启 DSH。

## 常见问题

- **安装后看不到工具**：扩展包未启用，或当前会话是旧的。在 **插件** 中启用并新开会话。
- **卡片提示“宿主插件仍是旧版本”（`host-outdated` / `invalid-action`）**：浏览器里的客户端已更新，但 Host 仍运行旧版 `index.js`。在 **插件** 页把 **Everything 搜索** 停用再启用（或重启 DSH），刷新页面后重试；不需要重装。
- **没有安装 Everything**：插件只附带 `es.exe`，不包含 Everything 本体。`mcp__everything__status` 会返回
  `everything_installed: no` 和 `install_hint`。请从 <https://www.voidtools.com/downloads/> 下载安装并启动一次后
  重试；若装在自定义目录，请设置 `EVERYTHING_EXE_PATH`。
- **`es.exe failed with IPC error` / `everything_running: no`**：Everything 已安装但没有运行。用
  `mcp__everything__cli` 的 `args: ["-startup"]` 启动它，或正常打开 Everything 后重试。
- **Everything 装在别处**：按上文设置 `EVERYTHING_EXE_PATH`（指向 `Everything.exe`）或 `EVERYTHING_ES_PATH`
  （指向另一个 `es.exe`）。
- **插件页没有“更新/升级”按钮**：未固定 commit 的 GitHub 安装本来就不参与插件页更新流程。移除旧包后重新
  添加仓库地址（或本地克隆 `git pull` 后停用/启用）。
- **环境卡片里没有安装/下载按钮**：本机缺少 winget，或你正通过远程/配对浏览器查看 DSH。前者请使用官网下载页，
  后者请在运行 DSH 的本机打开。
- **`Cannot find module ... mcp-server.mjs`**：包不在 `<档案>\node_modules\@local\everything-mcp`。请用仓库
  地址重新安装，不要手工复制文件。
- **`es.exe was not found`**：重新安装插件，或用 `EVERYTHING_ES_PATH` 指向有效的 `es.exe`。

## 包内容

扩展包（`npm pack` 产物）包含以下文件；`test/`、`.github/` 与 `.gitattributes` 只存在于仓库，不在发布包内：

| 路径 | 作用 |
|---|---|
| `package.json` | Bundle 清单：包名 `@local/everything-mcp`、版本 1.7.0、`private: true`、MIT 许可、exports、`files`、`dsh.bundle` 与 `dsh.client` 声明 |
| `cordis.patch.yml` | Loader 行：`mcp-everything`（MCP 客户端）、`everything-ui`（Host + Client UI 行）与 `skill-filesystem-everything`（技能目录提供者）；Win32 平台守卫 |
| `index.js` | Host 操作桥：`POST /everything-mcp/actions`，提供状态、winget 安装/下载与启动，带鉴权、同源校验与仅回环可变更限制 |
| `client.js` | DSH Web UI：通过 `plugins.bundle.settings`、`settings.section` 与 `settings.section.icon` 提供「Everything 环境」卡片 |
| `lib/` | Host 与 MCP 服务共享的辅助模块：Everything/es.exe 路径定位（含托管更新）、安全系统工具查找、进程树终止、文本清理、版本比较、ZIP 提取与官方更新源检查 |
| `server/mcp-server.mjs` | 自包含的 stdio MCP 服务（无 npm 依赖），版本 1.7.0 |
| `server/bin/es.exe` | 随包原样附带的 Everything 命令行接口 1.1.0.27 |
| `skills/everything/` | `everything-search` 技能及其查询语法/命令行参考 |
| `locale/en.json`、`locale/zh.json` | 插件标题、描述与详情文档路径 |
| `icon.svg` | 插件图标 |
| `docs/DETAIL.md`、`docs/DETAIL.zh.md` | 插件详情文档（英文/中文），各自指向对应的预览图 |
| `docs/preview.svg`、`docs/preview.zh.svg` | 详情预览图（英文/中文） |
| `docs/INSTALL.md` | 本文档 |
| `assets/hero.svg` | README 横幅 |
| `README.md`、`README.en.md`、`CHANGELOG.md`、`SECURITY.md` | 项目文档、版本记录与安全策略 |
| `scripts/smoke.mjs` | MCP 协议冒烟脚本（`node scripts/smoke.mjs`） |
| `LICENSE` | 本项目 MIT 许可（版权人 XueyuanPang-Google） |
| `THIRD_PARTY_NOTICES.md` | 随包 `es.exe` 的来源、SHA-256、许可全文与归属说明 |

## 许可

- **本项目** 采用 MIT License，见 [LICENSE](../LICENSE)；版权人 XueyuanPang-Google。
- **`server/bin/es.exe`** 是 voidtools Everything Command Line Interface **1.1.0.27**，原样随包附带，**不适用
  本项目 MIT 许可**。它来自官方 `https://www.voidtools.com/ES-1.1.0.27.zip` 压缩包（由官方 Command Line
  Interface 页面链接）；随包二进制的 SHA-256 为
  `5101B3A6D9542DE378E077F4B8C66C4E608D3BFF088092427749B65FBB18B342`，与官方压缩包中的 `es.exe` 逐字节一致。
  voidtools 许可全文（Everything 许可 + Perl-Compatible Regular Expressions 许可）见
  [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)。再分发本包时请保留该文件；CI 会把二进制与该 SHA-256 基线比较。
- **Everything 本体**不包含在本包中，请另行从 voidtools 安装；使用 Everything 本体时同样适用其许可条款。
