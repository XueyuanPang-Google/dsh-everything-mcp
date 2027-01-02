<div align="center">

<img src="assets/hero.svg" width="100%" alt="Everything Search for DeepSeek Harness" />

# Everything Search <sub>for DeepSeek Harness</sub>

**把 Windows Everything 的文件名索引，接入 DeepSeek Harness。**<br/>
全盘定位 · 路径与元数据 · Everything 原生语法 · 零目录遍历

[![DSH](https://img.shields.io/badge/DSH-%5E0.4.1--alpha.2-4B32C3?style=for-the-badge)](#运行前提)
[![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6?style=for-the-badge&logo=windows11&logoColor=white)](#运行前提)
[![MCP](https://img.shields.io/badge/MCP-6%20tools-F97316?style=for-the-badge)](#-工具一览)
[![License](https://img.shields.io/badge/license-MIT-2ea043?style=for-the-badge)](LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/XueyuanPang-Google/dsh-everything-mcp/ci.yml?branch=main&style=for-the-badge&label=CI&logo=githubactions&logoColor=white)](https://github.com/XueyuanPang-Google/dsh-everything-mcp/actions/workflows/ci.yml)
[![Stars](https://img.shields.io/github/stars/XueyuanPang-Google/dsh-everything-mcp?style=for-the-badge&logo=github&color=2ea043)](https://github.com/XueyuanPang-Google/dsh-everything-mcp/stargazers)

<br/>

**简体中文** · [English](README.en.md)

[✨ 亮点](#-亮点) · [🧰 工具一览](#-工具一览) · [🏗️ 工作原理](#-工作原理) · [📦 安装](#-安装) · [🔍 查询语法](#-查询语法速览) · [🛠️ 开发与测试](#-开发与测试) · [🚑 疑难排解](#-疑难排解) · [📄 许可](#-许可与第三方组件)

</div>

> [!IMPORTANT]
> **仅 Windows 10 / 11，仅通过 GitHub 安装。** 插件自带 MCP 服务端、`everything-search` 技能与 `es.exe`，但**不包含 Everything 本体**；请先安装并运行 [voidtools Everything](https://www.voidtools.com/downloads/)。本包**没有发布到 npm**（`package.json` 保持 `private: true`，`@local/everything-mcp` 只是本地包名，也不是 DSH 官方插件），`npm install @local/everything-mcp` 不可用；请使用下方的仓库地址或本地克隆安装。

<p align="center">
  <img src="docs/preview.zh.svg" width="100%" alt="Everything search — agent 工具调用与搜索结果预览" />
</p>

## ✨ 亮点

| | |
| :--- | :--- |
| ⚡ **全盘毫秒定位** | 直接查询 Everything 已建立的索引，不用猜根目录、不用递归 `glob`，也不用 `Get-ChildItem -Recurse` 扫盘。 |
| 🧠 **为 Agent 而设计** | 6 个职责清晰的 MCP 工具，保留 Everything 完整查询语法；结果带可信计数、整行截断与可继续的 `offset`。 |
| 🛡️ **结果可信、有护栏** | 区分“无匹配 / 索引为空 / offset 越界”；`show` 与 `cli` 拒绝安装、卸载、服务、管理员权限与 USN 日志类开关。 |
| 🪟 **真·开箱即用** | 零 npm 运行时依赖；MCP 服务运行在 DSH 自己的 Node 运行时上；`es.exe` 已随包附带；非 Windows 平台整体跳过。 |
| 🧩 **内置环境助手** | 「Everything 环境」卡片直接显示在 **插件 → Everything 搜索 →「设置」标签页**，也出现在 **DSH 设置页**和 `everything-ui` 组件行的「配置」页：状态检测、一键安装/下载（winget，缺失时只能打开官网下载页；未安装且本机有 winget 时还可复制 winget 安装命令）、一键启动，以及官网和下载页入口；还会从官方来源检查并更新 **es.exe** 与 **Everything**（1.4 稳定版 / 1.5 Beta，下载安装包时校验 SHA-256）。仅可在运行 DSH 的本机上操作。 |

## 🧰 工具一览

| 工具 | 能做什么 | 关键词 |
| :--- | :--- | :--- |
| `mcp__everything__search` | 按 Everything 语法检索文件与文件夹 | 列 / 排序 / 分页 / 正则 / 大小写 / 路径过滤 |
| `mcp__everything__count` | 只统计命中数量，可选总大小 | 不传输结果行 |
| `mcp__everything__export` | 把匹配结果导出为文件 | CSV · TSV · TXT · EFU · M3U · M3U8 |
| `mcp__everything__show` | 在 Everything 窗口中展示结果或调整布局 | 面向用户的桌面操作 |
| `mcp__everything__cli` | 执行文档中未包装的 Everything.exe 开关 | 重建索引 · 退出 · 会话恢复 |
| `mcp__everything__status` | 检查 Everything 与 `es.exe` 的版本和可用性 | 区分“未安装 / 未运行 / 运行中” |

## 🏗️ 工作原理

```mermaid
flowchart LR
    A["用户 / Agent"] -->|"mcp__everything__*"| B["DSH MCP Client"]
    B -->|"stdio · JSON-RPC"| C["mcp-server.mjs<br/>零依赖 MCP 服务"]
    C -->|"es.exe"| D[("Everything<br/>搜索索引")]
    C -->|"show / cli"| E["Everything.exe"]
    C -.->|"技能文档"| F["everything-search skill"]
    G["DSH Web UI<br/>Everything 环境卡片"] -->|"POST /everything-mcp/actions"| H["index.js<br/>Host 操作桥"]
    H -->|"winget / Everything.exe"| E
```

- `search` / `count` / `export` 只查询索引，**返回路径与元数据，不读取文件内容**（除非你在 Everything 中自行开启内容索引）。
- `show` / `cli` 才会操作 Everything 窗口、数据库或索引设置；环境卡片里的安装、下载与启动也只在本机生效。
- 服务和技能都随 bundle 分发，无需额外安装 Node.js 或 npm 包。

## 📦 安装

### 分发方式

- **仅 GitHub**：通过 `github:XueyuanPang-Google/dsh-everything-mcp` 或本地克隆安装。
- **未上 npm**：`package.json` 为 `private: true`，`npm publish` 会被拒绝；`publishConfig.access = "public"` 只是为将来可能的 npm 发布预留的设置，当前没有任何 npm 包可安装。
- 若将来要发布到 npm：需要先移除 `private`、把 `@local` 换成自有 scope（或改用未占用包名）、补全发布流程后再改 README。
- 版本以 `package.json`、`CHANGELOG.md` 与 MCP 服务的 `SERVER_VERSION` 为准（当前 **1.7.0**）；仓库从 `v1.3.0` 起提供 git tag 与 GitHub Release，但尚未发布到 npm。

### 运行前提

1. **Windows 10 / 11**；
2. 已安装并正在运行 [Everything](https://www.voidtools.com/downloads/)，且目标磁盘已加入索引（默认仅本地 NTFS 固定卷，移动盘与网络位置需在 Everything 里手动添加）；
3. DeepSeek Harness `^0.4.1-alpha.2`（声明在 `package.json` 的 `engines.dsh`，已在桌面版 0.4.1-alpha.2 上验证；无需另外安装 Node.js）。

### 安装步骤

1. 打开 DSH 的 **插件 → 添加插件**；
2. 输入仓库地址：

   ```text
   github:XueyuanPang-Google/dsh-everything-mcp
   ```

3. 按提示安装并启用（新装的扩展包可在安装完成界面选择**立即启用**），然后**新开一个会话**（工具列表与技能目录按会话生成）。

安装后，扩展包的「设置」标签页 →「包含的组件」中会列出 `cordis.patch.yml` 插入的三行：`mcp-everything`、`everything-ui`、`skill-filesystem-everything`。

也可以克隆到本地，再在「添加插件」中选择该目录：

```powershell
git clone https://github.com/XueyuanPang-Google/dsh-everything-mcp.git
```

档案会以 `link:` 引用该目录，安装后不要删除或移动它。修改或 `git pull` 后，在插件页把该扩展**停用再启用**（或重启 DSH）使 Host 侧代码重新加载；仅新开会话不一定触发重新加载。

### 升级方式（请先读）

- 用 `github:XueyuanPang-Google/dsh-everything-mcp` 这种**未固定 commit** 的地址安装时，DSH 不会把它视为可更新的 Git 版本（只有注册表安装，或固定到完整 40 位 commit 的 Git spec，才会被插件页的更新流程/`update` 标记覆盖），因此**插件页不会出现版本更新或一键升级入口**。
- **升级方式**：在 **插件** 页移除旧包，再重新添加一次仓库地址即可；`serverName` 仍是 `everything`，历史会话中的工具名保持不变。
- 需要可复现安装时，可以在地址后固定完整 commit：`github:XueyuanPang-Google/dsh-everything-mcp#<40 位 commit SHA>`；本仓库未加入插件索引，所以日常升级仍建议按上一条移除后重装（或本地克隆后 `git pull` 再停用/启用）。
- 当前版本为 1.7.0；变更见 [CHANGELOG.md](CHANGELOG.md)。升级前请保留历史会话中需要的工具调用记录（工具名不会变）。

### 更新 Everything 与 es.exe

Everything 已安装后，卡片会显示「版本更新」区块，可一键检查并更新两个组件：

- **es.exe**：从 GitHub `voidtools/ES` 的最新 release 下载并校验，更新后的 `es.exe` 保存在 `%LOCALAPPDATA%\dsh-everything-mcp\bin\es.exe`（Host 与 MCP 服务会自动优先使用它），不会改动插件包内的文件，重装插件后仍保留。可点「恢复内置 es.exe」回退到插件自带版本；若设置了 `EVERYTHING_ES_PATH`，该路径始终优先，卡片不会覆盖它。
- **Everything**：每次检查都会读取官网下载页，动态显示 1.4 稳定版与 1.5 Beta 的最新版本，不依赖插件发版。稳定版优先通过 `winget upgrade` 更新；winget 不可用或升级未生效时回退到官方安装包；1.5 Beta 使用官方安装包。安装包保存到下载目录下的 `Updates` 子目录，校验官网 SHA-256 后启动安装程序，由 Windows UAC 提示确认。安装了 1.5 Beta 后也可以点「切换到 1.4.x」重新安装稳定版（会明确警告是较旧版本，降级不走 winget，仍用官方安装包校验后启动）。
- **进度与取消**：更新时显示当前阶段（检查版本 / 下载 / 校验 / 安装 / 启动安装程序 / winget 升级）和下载字节数；下载或 winget 阶段可点「取消更新」，取消后不会替换旧文件。
- **插件自身版本**：更新区块同时检查本插件的 GitHub Releases 最新 tag；有新版时显示「打开 Release」链接。插件自身仍需在「插件」页重新安装或重新加载，`es.exe` 与 Everything 可继续独立更新。
- 更新检查只访问公开的官方来源（GitHub Releases 与 voidtools.com），不需要登录，也不依赖本插件发布新版本；即使插件停止维护，仍可继续获取官方最新的 `es.exe` 与 Everything。
- **GitHub 代理**：如果 GitHub 直连不稳定，可在启动 DSH 前设置 `EVERYTHING_GH_PROXY`（或 `GH_PROXY`）为代理前缀，多个用逗号分隔，例如 `https://gh-proxy.com/`；也支持 `{url}` 模板。`es.exe` 的版本查询与 ZIP 下载会优先走代理，失败后自动回退直连；GitHub API 不可用时还会回退到 release 页面解析最新 tag，下载仍校验 digest 和版本。第三方代理由你自行选择并信任。
- **系统代理**：Node 24+ 可在启动 DSH 前设置 `NODE_USE_ENV_PROXY=1` 以及 `HTTPS_PROXY` / `HTTP_PROXY`，让内置 `fetch` 使用系统 HTTP(S) 代理。
- 更新操作仅限运行 DSH 的本机，需要联网；网络不可用时会显示错误详情，并保留官网 / 官网下载页入口。

### 安装后的「Everything 环境」卡片在哪

- **扩展包的「设置」标签页**：**插件 → Everything 搜索 →「设置」**，卡片直接显示在「包含的组件」列表上方（`plugins.bundle.settings` 注册项）。
- **DSH 设置页**：设置侧栏的 **Everything 搜索**（`settings.section` 与 `settings.section.icon` 注册项）。
- **`everything-ui` 组件行的「配置」页**：**插件 → Everything 搜索 →「设置」标签页 →「包含的组件」→ `everything-ui` 行 →「配置」**。卡片由 `settings.section` 注册，该行与注册卡片的模块同为 `@local/everything-mcp`，所以也由这一行渲染。

卡片可以查看运行状态与版本、打开官网/官网下载页、通过 winget 一键安装或下载安装包（未安装且本机有 winget 时还可复制 winget 安装命令），并在 Everything 已安装但未运行时一键启动。安装前会要求确认，并可能弹出 Windows UAC 提示；安装包保存到系统「下载」文件夹下的 `Everything` 子目录（跟随 OneDrive 重定向，通常为 `%USERPROFILE%\Downloads\Everything`，以卡片显示的路径为准）。**安装与下载依赖 winget**，缺失时只能打开官网下载页；**安装、下载和启动只允许在运行 DSH 的本机执行**，通过远程/配对浏览器打开时只能看到脱敏后的状态。

更完整的安装、升级、环境变量与排障说明见 [docs/INSTALL.md](docs/INSTALL.md)。

### 第一次使用

在新会话中先调用：

```text
mcp__everything__status
```

健康状态会返回版本与运行状态，例如：

```text
everything_exe: C:\Program Files\Everything\Everything.exe
es_path: <profile>\node_modules\@local\everything-mcp\server\bin\es.exe
es_version: 1.1.0.27
everything_running: yes
everything_version: 1.5.0.1424
everything_installed: yes
```

然后就可以搜索了：

```text
mcp__everything__search { "query": "ext:pdf dm:last7days", "sort": "date_modified", "sort_descending": true, "max_results": 20 }
```

## 🔍 查询语法速览

`query` 直接交给 Everything 解析（完整语法见 [查询语法参考](skills/everything/references/query-syntax.md)）：

| 写法 | 含义 |
| :--- | :--- |
| `ext:pdf;docx` | 任一所列扩展名 |
| `dm:last7days` | 最近 7 天修改的滚动窗口（`dm:today` 为今天） |
| `size:>100mb` | 大于 100 MB |
| `\node_modules` | 完整路径包含该目录子树 |
| `!draft` | 排除名称含 `draft` 的项 |
| `path:D:\projects` | 限定在指定路径下 |

大小写、全词、完整路径、正则与路径范围等控制，也可以直接通过工具参数传入：`match_case`、`match_whole_word`、`match_path`、`regex`、`path`、`parent`、`files_only`、`folders_only`、`diacritics`。`content:` 只有在 Everything 中开启内容索引后才会有匹配结果；默认索引只含名称、路径、大小与时间。

## 📊 结果长什么样

```text
# Everything search: report ext:pdf
# total=214 returned=50 offset=0
Filename
C:\Users\me\Documents\report.pdf
C:\Users\me\Documents\2025\annual-report.pdf
# more results available: repeat with offset=50
```

- `total` 是索引报告的完整命中数；`returned` 是本次**实际返回**的行数；
- 输出超出预算（默认 8000 字符）时按整行截断，不会出现半截路径，`returned` 与分页提示始终和实际内容一致；
- `offset` 超过末尾时会明确区分于“没有匹配”。

## 🔒 安全与边界

| 范围 | 说明 |
| :--- | :--- |
| 读取范围 | 默认只索引名称、路径、大小与时间等元数据，**不读取文件内容**；搜索文件内容请用 `grep` / `read`。 |
| 空结果 | 只代表“当前索引里没有”，不代表文件不存在；未索引的卷或正在重建的索引都会造成漏检。 |
| 桌面操作 | `show` / `cli` 会作用于本机 Everything；`-reindex`、`-exit` 等开关请先确认影响。 |
| 危险开关 | 安装、卸载、服务、管理员/索引权限、配置、文件列表、重命名/复制、会话恢复与 USN 日志类开关会被拒绝（含 `/` 前缀、省略内部连字符与大小写变体），`show.options` 同样受保护；查询词以 `-` 或 `/` 开头也会被拒绝。 |
| 环境卡片 | 安装/下载/启动通过 Host 路由 `POST /everything-mcp/actions`（DSH `auth: 'required'`、同源校验、16 KB 请求上限；仅当 TCP 对端与 Host 均为回环且无代理转发头时允许变更）；winget 使用固定参数且不经过 shell。详见 [SECURITY.md](SECURITY.md)。 |
| 平台 | 仅 Windows；非 Windows 上通过 `dsh.bundle.platforms` 与 `disabled` 表达式整体跳过，不产生启动失败噪音。 |

## 🛠️ 开发与测试

```text
npm test        # node:test：test/mcp-server.test.mjs、test/ui.test.mjs、test/host.test.mjs、test/client.test.mjs
npm run smoke   # MCP 协议冒烟（node scripts/smoke.mjs，不需要安装 Everything）
node --check index.js
node --check client.js
node --check server/mcp-server.mjs
```

GitHub Actions 在 `windows-latest` 上使用 Node **22 与 24** 矩阵执行：`node --check`（index/client/server/lib）、`npm test`、协议冒烟、版本一致性检查（`package.json` 与 `SERVER_VERSION`）、随包 `es.exe` 的 SHA-256 基线比较（`5101B3A6…8B342`，并与 `THIRD_PARTY_NOTICES.md` 记录核对），以及 `npm pack --dry-run` 必需文件断言。

```text
cordis.patch.yml       # DSH bundle patch（插入三行：mcp-everything / everything-ui / skill-filesystem-everything，Win32 平台守卫）
index.js               # Host 半区：本地操作桥 POST /everything-mcp/actions（auth、同源、仅回环变更）
client.js              # DSH Web UI：settings.section + 导航图标 + plugins.bundle.settings（Everything 环境卡片）
lib/                   # Host 与 MCP 服务共享的路径定位、系统工具、进程树与文本清理逻辑
server/mcp-server.mjs  # 自包含 stdio MCP 服务（零 npm 依赖）
server/bin/es.exe      # 随包附带的 Everything 命令行接口 1.1.0.27（许可见 THIRD_PARTY_NOTICES.md）
skills/everything/     # everything-search 技能与查询/命令行参考
test/                  # node:test 回归测试（MCP 服务、Host 路由、客户端渲染等）
scripts/smoke.mjs      # MCP 协议冒烟脚本
docs/                  # INSTALL.md、插件详情页文档与本地化预览图
assets/hero.svg        # README 横幅
locale/                # 插件标题、描述与详情文档路径（en / zh）
LICENSE                # 本项目 MIT 许可
THIRD_PARTY_NOTICES.md # es.exe 来源、SHA-256 与 voidtools 许可全文
CHANGELOG.md           # 版本记录
SECURITY.md            # 漏洞报告与安全模型
.gitattributes         # 文本 LF、二进制资产保护
.github/workflows/ci.yml # CI 工作流
```

`test/`、`.github/` 与 `.gitattributes` 不在发布包内（`npm pack` 不会包含）；安装后的包内容以 `package.json` 的 `files` 为准。

## 🚑 疑难排解

| 现象 | 处理 |
| :--- | :--- |
| `everything_installed: no` | 安装 Everything：<https://www.voidtools.com/downloads/>，启动一次后重试；自定义目录请设置 `EVERYTHING_EXE_PATH`。 |
| `everything_running: no` | 用 `mcp__everything__cli` 的 `args: ["-startup"]` 启动，或从开始菜单打开 Everything。 |
| 安装后看不到工具 | 确认插件已启用，并新开一个会话。 |
| 插件页没有“更新/升级”按钮 | 未固定 commit 的 GitHub 安装不参与插件页更新流程；移除旧包后重新添加仓库地址，或本地克隆后 `git pull` 并停用/启用。 |
| 卡片提示“宿主插件仍是旧版本”（`host-outdated` / `invalid-action`） | 浏览器里的客户端已更新，但 Host 仍运行旧代码。到 **插件** 页把 **Everything 搜索** 停用再启用（或重启 DSH），刷新页面后重试；不需要重装插件。 |
| 环境卡片里没有安装/下载按钮 | 本机没有 winget，或你是从远程/配对浏览器访问；前者请用官网下载页，后者请在运行 DSH 的本机打开。 |
| U 盘、移动硬盘或网络位置搜不到 | 在 Everything 的选项中把对应卷/文件夹加入索引。 |
| `es.exe failed with IPC error` | Everything 未运行；启动后重试。 |
| `Cannot find module ... mcp-server.mjs` | 通过插件系统重新安装，不要手工搬移文件。 |
| 包路径或 `es.exe` 位置异常 | 设置 `EVERYTHING_ES_PATH` 指向有效的 `es.exe` 后重启 DSH。 |

## 📄 许可与第三方组件

- **本项目**：MIT License，版权人 XueyuanPang-Google；全文见 [LICENSE](LICENSE)。
- **随包的 `server/bin/es.exe`**：voidtools Everything Command Line Interface **1.1.0.27**，原样随包附带，**不适用本项目 MIT 许可**。其来源（官方 `ES-1.1.0.27.zip`）、SHA-256（`5101B3A6D9542DE378E077F4B8C66C4E608D3BFF088092427749B65FBB18B342`）与 voidtools 许可全文（Everything + PCRE）见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。如需再分发，请保留该文件。
- **Everything 本体**不包含在本包中；请从 voidtools 官方渠道安装。本项目与 voidtools、DeepSeek 均无隶属或背书关系。
- 安全问题与支持版本见 [SECURITY.md](SECURITY.md)。

## 🙏 致谢

- [voidtools Everything](https://www.voidtools.com/) 提供索引与命令行接口；`es.exe` 原样随包附带，归属与许可说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- 本项目与 DeepSeek、voidtools 均无隶属或背书关系。

## 🏷️ 维护者备注：GitHub topics 建议

仓库目前未设置 GitHub topics；建议在 **Settings → Topics** 填写与 `package.json` `keywords` 对齐的标签，便于被发现：

`deepseek-harness` · `dsh-plugin` · `dsh-bundle` · `everything-search` · `voidtools` · `file-search` · `windows` · `mcp` · `mcp-server`

当前分发仍为 GitHub-only（`private: true`，未上 npm）；如需发布 npm/插件市场，请先完成 `CHANGELOG.md` 的发布说明、移除 `private`、改用自有 scope，并更新本 README 的安装说明。

<div align="center">

**如果这个插件帮到了你，欢迎点个 ⭐ Star！**

</div>
