# Everything search — DeepSeek Harness 插件

把 Windows 上 [Everything](https://www.voidtools.com/) 的文件名索引接入 DeepSeek Harness，提供 6 个 `mcp__everything__*` 工具和 `everything-search` 技能。插件内含 MCP 服务端、随包附带的 `es.exe` 和技能文档，无需额外安装 Node.js 或 npm 依赖。

## 工具

| 工具 | 用途 |
|---|---|
| `mcp__everything__search` | 按 Everything 语法检索文件/文件夹，支持列、排序、分页 |
| `mcp__everything__count` | 统计匹配数量与总大小 |
| `mcp__everything__export` | 导出 CSV / TSV / TXT / EFU / M3U |
| `mcp__everything__show` | 在 Everything 窗口中展示结果或调整窗口 |
| `mcp__everything__cli` | 执行额外的 Everything.exe 开关（重建索引、退出等） |
| `mcp__everything__status` | 检查 Everything 与 `es.exe` 的可用性和版本 |

## 要点

- 仅 Windows；在非 Windows 平台上通过 `dsh.bundle.platforms: ["win32"]` 与 `disabled` 表达式整体跳过。
- `search` / `count` / `export` 只查询索引，返回路径与元数据，不读取文件内容；空结果只说明“当前索引没有”，不代表文件不存在。
- `show` / `cli` 会作用于本机 Everything；安装、卸载、服务、管理员/索引权限与 USN 日志类开关会被拒绝。
- 搜索结果按整行截断，`returned=` 与实际行数一致；`offset` 越界与“无匹配”会给出不同提示。
- 要求 DSH `^0.4.0-rc.1`，声明在 `package.json` 的 `engines.dsh`。

## 文档与安装

安装、验证、升级与排障见 [docs/INSTALL.md](docs/INSTALL.md)；插件介绍见 [docs/DETAIL.md](docs/DETAIL.md)。

## 开发与测试

```text
node --test test      # 单元测试（当前 12 项）
node scripts/smoke.mjs # MCP 协议冒烟（不需要安装 Everything）
```

`es.exe` 随包附带，版本与来源说明见安装文档；GitHub Actions 会在 Windows 上运行单元测试与协议冒烟并记录其 SHA-256。
