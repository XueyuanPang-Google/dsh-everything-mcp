<div align="center">

<img src="assets/hero.svg" width="100%" alt="Everything Search for DeepSeek Harness" />

# Everything Search <sub>for DeepSeek Harness</sub>

**把 Windows Everything 的文件名索引，接入 DeepSeek Harness。**  
全盘定位 · 路径与元数据 · Everything 原生语法 · 零目录遍历

[![DSH](https://img.shields.io/badge/DSH-%5E0.4.1--alpha.2-4B32C3?style=for-the-badge)](#运行前提)
[![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6?style=for-the-badge&logo=windows11&logoColor=white)](#运行前提)
[![MCP](https://img.shields.io/badge/MCP-6%20tools-F97316?style=for-the-badge)](#-工具一览)
[![CI](https://img.shields.io/github/actions/workflow/status/XueyuanPang-Google/dsh-everything-mcp/ci.yml?branch=main&style=for-the-badge&label=CI&logo=githubactions&logoColor=white)](https://github.com/XueyuanPang-Google/dsh-everything-mcp/actions/workflows/ci.yml)
[![Stars](https://img.shields.io/github/stars/XueyuanPang-Google/dsh-everything-mcp?style=for-the-badge&logo=github&color=2ea043)](https://github.com/XueyuanPang-Google/dsh-everything-mcp/stargazers)

<br/>

[✨ 亮点](#-亮点) · [🧰 工具一览](#-工具一览) · [🏗️ 工作原理](#-工作原理) · [📦 安装](#-安装) · [🔍 查询语法](#-查询语法速览) · [🛠️ 开发与测试](#-开发与测试) · [🚑 疑难排解](#-疑难排解)

</div>

> [!IMPORTANT]
> **仅 Windows 10 / 11。** 插件自带 MCP 服务端、`everything-search` 技能与 `es.exe`，但**不包含 Everything 本体**。请先安装并运行 [voidtools Everything](https://www.voidtools.com/downloads/)；缺失时 `mcp__everything__status` 会给出明确引导。

<p align="center">
  <img src="docs/preview.svg" width="100%" alt="Everything search — agent 工具调用与搜索结果预览" />
</p>

## ✨ 亮点

| | |
| :--- | :--- |
| ⚡ **全盘毫秒定位** | 直接查询 Everything 已建立的索引，不用猜根目录、不用递归 `glob`，也不用 `Get-ChildItem -Recurse` 扫盘。 |
| 🧠 **为 Agent 而设计** | 6 个职责清晰的 MCP 工具，保留 Everything 完整查询语法；结果带可信计数、整行截断与可继续的 `offset`。 |
| 🛡️ **结果可信、有护栏** | 区分“无匹配 / 索引为空 / offset 越界”；`show` 与 `cli` 拒绝安装、卸载、服务、管理员权限与 USN 日志类开关。 |
| 🪟 **真·开箱即用** | 零 npm 依赖；MCP 服务运行在 DSH 自己的 Node 运行时上；`es.exe` 已随包附带；非 Windows 平台整体跳过。 |
| 🧩 **内置环境助手** | 扩展包详情页的「设置」标签页和 DSH 设置页提供「Everything 环境」卡片：状态检测、一键安装/下载（winget）、一键启动，以及官网和下载页入口。 |

## 🧰 工具一览

| 工具 | 能做什么 | 关键词 |
| :--- | :--- | :--- |
| `mcp__everything__search` | 按 Everything 语法检索文件与文件夹 | 列 / 排序 / 分页 / 正则 / 大小写 / 路径过滤 |
| `mcp__everything__count` | 只统计命中数量，可选总大小 | 不传输结果行 |
| `mcp__everything__export` | 把匹配结果导出为文件 | CSV · TSV · TXT · EFU · M3U |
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
```

- `search` / `count` / `export` 只查询索引，**返回路径与元数据，不读取文件内容**。
- `show` / `cli` 才会操作 Everything 窗口、数据库或索引设置。
- 服务和技能都随 bundle 分发，无需额外安装 Node.js 或 npm 包。

## 📦 安装

### 运行前提

1. **Windows 10 / 11**；
2. 已安装并正在运行 [Everything](https://www.voidtools.com/downloads/)，且目标磁盘已加入索引（默认仅本地 NTFS 固定卷，移动盘与网络位置需在 Everything 里手动添加）；
3. DeepSeek Harness `^0.4.1-alpha.2`（声明在 `package.json` 的 `engines.dsh`）。

### 安装步骤

1. 打开 DSH 的 **插件 → 添加插件**；
2. 输入仓库地址：

   ```text
   github:XueyuanPang-Google/dsh-everything-mcp
   ```

3. 确认 **Everything search** 已启用，然后**新开一个会话**（工具列表与技能目录按会话生成）。

也可以克隆到本地，再在「添加插件」中选择该目录：

```powershell
git clone https://github.com/XueyuanPang-Google/dsh-everything-mcp.git
```

安装完成后，扩展包详情页的「设置」标签页和 DSH 设置页会显示「Everything 环境」卡片：可查看运行状态，未安装时一键安装或下载安装包，已安装未运行时一键启动，并直接打开官网/官网下载页。安装/下载依赖 winget，且这些本机操作只允许在运行 DSH 的电脑上执行。

更完整的安装、升级与排障说明见 [docs/INSTALL.md](docs/INSTALL.md)。

### 第一次使用

在新会话中先调用：

```text
mcp__everything__status
```

健康状态会返回版本与运行状态，例如：

```text
everything_exe: C:\Program Files\Everything\Everything.exe
es_version: 1.1.0.27
everything_running: yes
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

大小写、全词、完整路径、正则与路径范围等控制，也可以直接通过工具参数传入：`match_case`、`match_whole_word`、`match_path`、`regex`、`path`、`parent`、`files_only`、`folders_only`。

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
- 输出超出预算时按整行截断，不会出现半截路径，`returned` 与分页提示始终和实际内容一致；
- `offset` 超过末尾时会明确区分于“没有匹配”。

## 🔒 安全与边界

| 范围 | 说明 |
| :--- | :--- |
| 读取范围 | 只索引名称、路径、大小与时间等元数据，**不读取文件内容**；搜索文件内容请用 `grep` / `read`。 |
| 空结果 | 只代表“当前索引里没有”，不代表文件不存在；未索引的卷或正在重建的索引都会造成漏检。 |
| 桌面操作 | `show` / `cli` 会作用于本机 Everything；`-reindex`、`-exit` 等开关请先确认影响。 |
| 危险开关 | 安装、卸载、服务、管理员/索引权限与 USN 日志类开关会被拒绝，`show.options` 同样受保护。 |
| 平台 | 仅 Windows；非 Windows 上通过 `dsh.bundle.platforms` 与 `disabled` 表达式整体跳过，不产生启动失败噪音。 |

## 🛠️ 开发与测试

```text
node --test test/mcp-server.test.mjs test/ui.test.mjs  # 15 项单元测试
node scripts/smoke.mjs # MCP 协议冒烟（不需要安装 Everything）
```

GitHub Actions 在 `windows-latest` 上执行语法检查、单元测试与协议冒烟，并记录随包 `es.exe` 的 SHA-256。

```text
server/mcp-server.mjs   # 自包含 stdio MCP 服务（零 npm 依赖）
server/bin/es.exe       # 随包附带的 Everything 命令行接口
skills/everything/      # everything-search 技能与查询/命令行参考
test/                   # 15 项 node:test 回归测试（含 UI 客户端与 Host 路由）
scripts/smoke.mjs       # MCP 协议冒烟脚本
docs/                   # 安装、排障与插件详情页素材
assets/hero.svg         # README 横幅
cordis.patch.yml        # DSH bundle patch（Win32 平台守卫）
```

## 🚑 疑难排解

| 现象 | 处理 |
| :--- | :--- |
| `everything_installed: no` | 安装 Everything：<https://www.voidtools.com/downloads/>，启动一次后重试；自定义目录请设置 `EVERYTHING_EXE_PATH`。 |
| `everything_running: no` | 用 `mcp__everything__cli` 的 `args: ["-startup"]` 启动，或从开始菜单打开 Everything。 |
| 安装后看不到工具 | 确认插件已启用，并新开一个会话。 |
| U 盘、移动硬盘或网络位置搜不到 | 在 Everything 的选项中把对应卷/文件夹加入索引。 |
| `es.exe failed with IPC error` | Everything 未运行；启动后重试。 |
| `Cannot find module ... mcp-server.mjs` | 通过插件系统重新安装，不要手工搬移文件。 |

## 🙏 致谢

- [voidtools Everything](https://www.voidtools.com/) 提供索引与命令行接口；`es.exe` 原样随包附带，归属与许可说明见 [docs/INSTALL.md](docs/INSTALL.md)。
- 本项目与 voidtools 无隶属或背书关系。

<div align="center">

**如果这个插件帮到了你，欢迎点个 ⭐ Star！**

</div>
