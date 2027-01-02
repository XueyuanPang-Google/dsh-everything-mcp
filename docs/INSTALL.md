# Everything search — install on another PC

`@local/everything-mcp` is a DeepSeek Harness bundle. It adds six `mcp__everything__*` tools
(`search`, `count`, `export`, `show`, `cli`, `status`) and the `everything-search` skill, all backed by
the Everything index on the local machine.

## Requirements

- **Windows 10 or 11.** Everything is a Windows program; this bundle does nothing on other systems.
- **Everything installed and running** — <https://www.voidtools.com>. The tools talk to it through its
  command-line interface. Use `mcp__everything__cli` with `args: ["-startup"]` if it is not running.
- **DeepSeek Harness desktop** `^0.4.1-alpha.2` (developed against 0.4.1-alpha.2). No Node.js install is needed: the MCP
  server runs on the same runtime that hosts the Harness, and `es.exe` is bundled.
- The volume you search must be indexed by Everything. The index stores names, sizes and dates — not
  file contents.

## Install

The plugin is distributed as a DeepSeek Harness bundle from
<https://github.com/XueyuanPang-Google/dsh-everything-mcp>. The patch contains **no absolute paths**,
so the same source works on every Windows PC.

### From the repository address

1. In DeepSeek Harness open **Plugins**, choose **Add plugin**, and enter:

   ```
   github:XueyuanPang-Google/dsh-everything-mcp
   ```

2. Make sure the new **Everything search** bundle is enabled in **Plugins**. The three rows it inserts
   (`mcp-everything`, `everything-ui`, `skill-filesystem-everything`) appear immediately.
3. Open a **new session** — the tool list and the skill catalog are built per session.

### From a local clone

```powershell
git clone https://github.com/XueyuanPang-Google/dsh-everything-mcp.git
```

Pick that folder in **Add plugin**. The profile links to the folder, so do not delete or move it after
installing; changes are picked up after reloading the plugin or opening a new session.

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

The **Everything search** bundle's **Settings** tab and the DSH Settings page also show an
**Everything environment** card with live status, official website/download links, one-click install or
download through winget, and a start button when Everything is installed but not running. Install and
download require winget, and these local actions only work on the machine running DSH.

Then call `mcp__everything__search` with a query such as `ext:pdf` — a list of full paths
should come back. The `everything-search` skill should be listed in the session's skill catalog.

## Troubleshooting

- **Tools missing after install:** the bundle is installed but disabled, or the session is old. Enable
  it in **Plugins** and open a new session.
- **Everything is not installed:** the plugin ships `es.exe` but not Everything itself.
  `mcp__everything__status` reports `everything_installed: no` and an `install_hint`. Download and
  install Everything from <https://www.voidtools.com/downloads/>, start it once, then retry. If it is
  installed in a custom folder, set `EVERYTHING_EXE_PATH`.
- **`es.exe failed with IPC error` / `everything_running: no`:** Everything is not running. Start it
  (`mcp__everything__cli`, `args: ["-startup"]`) or launch it normally, then retry.
- **Everything lives somewhere unusual:** set `EVERYTHING_EXE_PATH` to the full path of
  `Everything.exe`, or `EVERYTHING_ES_PATH` to a different `es.exe`, in the environment of the
  Harness process (for example a `.env` next to the profile). The defaults cover a standard install
  under `C:\Program Files\Everything` and the bundled CLI.
- **`Cannot find module ... mcp-server.mjs`:** the package is not at
  `<profile>\node_modules\@local\everything-mcp`. Reinstall it from the repository address instead of
  copying files by hand.

## Upgrade and removal

- **Upgrade:** remove the bundle in **Plugins**, then add the repository address again. Session history
  keeps the tool names because `serverName` stays `everything`.
- **Remove:** disable or remove the bundle in **Plugins**. The tools, the skill, and the rows in
  `cordis.patch.yml` disappear; nothing else on the PC is touched.

## What is inside

| Path | Purpose |
|---|---|
| `cordis.patch.yml` | Loader rows: the MCP client entry, the UI Host bridge and the skill directory provider |
| `index.js`, `client.js` | Host action bridge and DSH Web UI cards (bundle Settings tab and DSH Settings) |
| `server/mcp-server.mjs` | Self-contained stdio MCP server (no npm dependencies) |
| `server/bin/es.exe` | Everything command-line interface 1.1.0.27, bundled |
| `skills/everything/` | The `everything-search` skill and its references |
| `locale/`, `icon.svg`, `docs/` | Plugin Manager title, description, icon and detail page |

`es.exe` is part of Everything by voidtools (<https://www.voidtools.com>) and is redistributed here
unmodified for use with this bundle. Everything is freeware; check the current licence terms before
redistributing this package outside your own devices.

---

# Everything 搜索 — 在另一台电脑上安装

`@local/everything-mcp` 是一个 DeepSeek Harness 扩展包，提供六个 `mcp__everything__*` 工具
（`search`、`count`、`export`、`show`、`cli`、`status`）以及 `everything-search` 技能，全部基于本机的
Everything 索引。

## 环境要求

- **Windows 10/11**：Everything 是 Windows 程序。
- **已安装并正在运行 Everything**：<https://www.voidtools.com>。工具通过其命令行接口工作；若未运行，
  可用 `mcp__everything__cli` 加 `args: ["-startup"]` 启动。
- **DeepSeek Harness 桌面版** `^0.4.1-alpha.2`（在 0.4.1-alpha.2 上开发）。无需另外安装 Node.js：MCP 服务运行在 Harness
  自身的运行时上，`es.exe` 已随包附带。
- 需要搜索的磁盘已被 Everything 索引。索引只含名称、大小和日期，不含文件内容。

## 安装

插件以 DeepSeek Harness bundle 的形式发布在
<https://github.com/XueyuanPang-Google/dsh-everything-mcp>，其中的 patch 不含任何绝对路径，同一份源码
可在任意 Windows 电脑上使用。

### 通过仓库地址安装

1. 打开 DeepSeek Harness 的 **插件（Plugins）** 页面，点击 **添加插件（Add plugin）**，填入：

   ```
   github:XueyuanPang-Google/dsh-everything-mcp
   ```

2. 在 **插件** 页确认新增的 **Everything 搜索** 已启用。它插入的三行（`mcp-everything`、
   `everything-ui`、`skill-filesystem-everything`）会立即出现。
3. 打开一个 **新会话**：工具列表和技能目录是按会话生成的。

### 通过本地克隆安装

```powershell
git clone https://github.com/XueyuanPang-Google/dsh-everything-mcp.git
```

在 **添加插件** 中选中该目录。档案会链接到该目录，安装后请不要删除或移动它；改动在重载插件或
新开会话后生效。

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

**Everything 搜索** 扩展包详情页的「设置」标签页和 DSH 设置页还会显示「Everything 环境」卡片：实时状态、
官网/下载页链接、通过 winget 的一键安装/下载，以及已安装未运行时的启动按钮。安装/下载依赖 winget，
且这些本机操作只允许在运行 DSH 的电脑上执行。

再调用 `mcp__everything__search` 搜索 `ext:pdf` 之类的条件，应返回带完整路径的结果列表，并且技能目录中
能看到 `everything-search`。

## 常见问题

- **安装后看不到工具**：扩展包未启用，或当前会话是旧的。在 **插件** 中启用并新开会话。
- **没有安装 Everything**：插件只附带 `es.exe`，不包含 Everything 本体。`mcp__everything__status` 会返回
  `everything_installed: no` 和 `install_hint`。请从 <https://www.voidtools.com/downloads/> 下载安装并启动一次后
  重试；若装在自定义目录，请设置 `EVERYTHING_EXE_PATH`。
- **`es.exe failed with IPC error` / `everything_running: no`**：Everything 已安装但没有运行。用
  `mcp__everything__cli` 的 `args: ["-startup"]` 启动它，或正常打开 Everything 后重试。
- **Everything 装在别处**：在 Harness 进程的环境里（例如档案目录旁的 `.env`）设置
  `EVERYTHING_EXE_PATH` 指向 `Everything.exe`，或用 `EVERYTHING_ES_PATH` 指定另一个 `es.exe`。
  默认已覆盖 `C:\Program Files\Everything` 和随包附带的 CLI。
- **`Cannot find module ... mcp-server.mjs`**：包不在 `<档案>\node_modules\@local\everything-mcp`。
  请用仓库地址重新安装，不要手工复制文件。

## 升级与卸载

- **升级**：在 **插件** 中移除旧包，再添加一次仓库地址。`serverName` 仍为 `everything`，历史会话中的工具名
  保持不变。
- **卸载**：在 **插件** 中禁用或移除。工具、技能以及 `cordis.patch.yml` 中的行都会消失，不影响其他内容。

## 包内容

| 路径 | 作用 |
|---|---|
| `cordis.patch.yml` | Loader 行：MCP 客户端条目、UI Host 桥与技能目录提供者 |
| `index.js`、`client.js` | Host 操作桥与 DSH Web UI 卡片（扩展包设置标签页与 DSH 设置页） |
| `server/mcp-server.mjs` | 自包含的 stdio MCP 服务（无 npm 依赖） |
| `server/bin/es.exe` | 随包附带的 Everything 命令行接口 1.1.0.27 |
| `skills/everything/` | `everything-search` 技能及其参考资料 |
| `locale/`、`icon.svg`、`docs/` | 插件管理器的标题、描述、图标与详情页 |

`es.exe` 属于 voidtools 的 Everything（<https://www.voidtools.com>），此处原样附带以供本扩展包使用。
Everything 为免费软件；若要在自己的设备之外再分发本包，请先确认其当前的许可条款。
