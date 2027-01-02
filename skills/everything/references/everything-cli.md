# Everything.exe 命令行参考

Everything 1.5 的 `Everything.exe -help` 全文。`mcp__everything__show` 的 `options`、
`mcp__everything__cli` 的 `args` 都直接使用这里的开关，一个元素一个开关。
命令行中短横 (`-`) 将被忽略；开关也可以用 `/` 开头，内部短横可以省略。插件会先规范化（去掉开头 `-`/`/`、删除内部 `-`、转小写）再匹配黑名单。

语法：`Everything.exe [文件名] [-选项]`

## 搜索选项

| 开关 | 说明 |
|---|---|
| `-basename <path>` | 搜索指定路径下文件名（包含扩展名）。 |
| `-bookmark <name>` | 打开书签。 |
| `-case` / `-no-case` | 启用或禁用大小写匹配。 |
| `-diacritics` / `-no-diacritics` | 启用或禁用变音符匹配。 |
| `-explore <path-list>` | 设置文件夹边栏选区到指定分号 (;) 间隔的路径列表。 |
| `-explore-expand` | 与 `-explore` 或 `-explore-path` 组合，在文件夹边栏中展开浏览的对象。 |
| `-explore-sub-folders` / `-no-explore-sub-folders` | 与 `-explore` 组合，启用或禁用搜索子文件夹。 |
| `-extension <filename>` | 搜索指定扩展名的文件。 |
| `-filename <filename>` | 搜索文件或文件夹。 |
| `-filter <name>` | 选择一个搜索筛选器。 |
| `-home` | 打开主页搜索。 |
| `-ignore-punctuation` / `-no-ignore-punctuation` | 匹配或忽略文件名标点。 |
| `-ignore-white-space` / `-no-ignore-white-space` | 匹配或忽略文件名空白符。 |
| `-local` | 加载本地数据库。 |
| `-match-path` / `-no-match-path` | 匹配全路径或仅文件名。 |
| `-omit-results` / `-no-omit-results` | 启用或禁用结果忽略。 |
| `-path <path>` / `-p <path>` | 搜索路径。 |
| `-path-part <filename>` | 搜索包含指定名称的部分路径。 |
| `-parent <path>` | 搜索指定文件夹下的文件和子文件夹。 |
| `-prefix` / `-no-prefix` | 匹配单词开头。 |
| `-regex` / `-no-regex` | 启用正则表达式。 |
| `-search <text>` / `-s <text>` | 设置搜索。 |
| `-search* ...` / `-s* ...` | 设置当前命令行为搜索；当前命令行以纯文本方式处理。 |
| `-search-file-list <filename>` | 从文件名列表中搜索指定文件名。 |
| `-stem <filename>` | 从指定文件名搜索词干。 |
| `-suffix` / `-no-suffix` | 匹配单词末尾。 |
| `-temp-omit-results` / `-no-temp-omit-results` | 启用或禁用临时结果忽略。 |
| `-whole-words` / `-ww` / `-no-whole-words` / `-no-ww` | 启用或禁用全词匹配。 |
| `-url <[es:]search>` | 从 es: URL 中设置搜索。 |

## 结果选项

| 开关 | 说明 |
|---|---|
| `-columns <property-list>` / `-add-columns` / `-remove-columns` | 按列表设定、添加或移除指定分栏（列表以分号分隔）。 |
| `-details` | 显示结果详情。 |
| `-select <filename>` | 聚焦并选择指定结果。 |
| `-select-bottom-result` / `-select-last-run-result` / `-select-most-run-result` / `-select-top-result` | 聚焦并选择指定结果。 |
| `-sort <name>` | 为指定属性名设定排序。 |
| `-sort-ascending` / `-sort-descending` | 升序或降序排序。 |
| `-secondary-sort <name>` / `-secondary-sort-ascending` / `-secondary-sort-descending` | 二级排序。 |
| `-tertiary-sort <name>` / `-tertiary-sort-ascending` / `-tertiary-sort-descending` | 三级排序。 |
| `-thumbnails` | 以缩略图视图显示结果。 |
| `-thumbnail-size <size>` | 指定缩略图像素大小。 |

## 窗口选项

| 开关 | 说明 |
|---|---|
| `-bookmarks-sidebar` / `-folders-sidebar` / `-preview` / `-filters-sidebar`（及对应 `-no-*`） | 显示或隐藏指定边栏。 |
| `-close` | 关闭当前搜索窗口。 |
| `-close-all` | 关闭全部搜索窗口。 |
| `-filters-bar` / `-no-filters-bar` | 显示或隐藏筛选器栏。 |
| `-filter-bar-right-align` / `-no-filter-bar-right-align` | 控制筛选器栏显示位置。 |
| `-focus-folders-sidebar` / `-focus-result-list` / `-focus-search-edit` | 聚焦指定控制项。 |
| `-fullscreen` / `-no-fullscreen` | 是否全屏显示搜索窗口。 |
| `-invert-layout` / `-no-invert-layout` | 反转阅读排序。 |
| `-maximize` / `-no-maximize` | 最大化或恢复搜索窗口。 |
| `-menu` / `-fullscreen-menu` / `-no-menu` / `-no-fullscreen-menu` | 显示或隐藏菜单。 |
| `-minimize` / `-unminimize` | 最小化或非最小化搜索窗口。 |
| `-minimize-all` / `-unminimize-all` | 最小化或非最小化全部搜索窗口。 |
| `-new-window` / `-no-new-window` | 创建新的搜索窗口或打开存在的搜索窗口。 |
| `-new-tab` / `-no-new-tab` | 创建新的分栏或打开存在的窗口。 |
| `-ontop` / `-no-ontop` | 启用或禁用置顶。 |
| `-standard-theme` / `-dark-theme` | 设定标准或黑暗模式主题。 |
| `-status-bar` / `-no-status-bar` | 显示或隐藏状态栏。 |
| `-toggle-window` | 隐藏当前活动搜索窗口或显示搜索窗口。 |
| `-x <x>` `-y <y>` `-width <width>` `-height <height>` | 设定窗口位置和尺寸。 |
| `-zoom <percent>` | 设定窗口缩放。 |

## 数据库选项

| 开关 | 说明 |
|---|---|
| `-add-exclude-folders` / `-exclude-folders <folder-path-list>` | 添加或选择分号分隔的文件夹列表以排除。 |
| `-add-filelists` / `-filelists <filelist-filename-list>` | 添加或选择分号分隔的文件列表列表以索引。 |
| `-add-folders` / `-folders <folder-path-list>` | 添加或选择分号分隔的文件夹列表以索引。 |
| `-add-network-indexes` / `-network-indexes <host-list>` | 添加或选择分号分隔的网络驱动器列表以索引。 |
| `-add-properties` / `-properties <list>` | 添加或选择分号分隔的属性列表以索引。 |
| `-add-volumes` / `-volumes <volume-list>` | 添加或选择分号分隔的卷列表以索引。 |
| `-db <filename>` | 指定数据库名称。 |
| `-load-delay <milliseconds>` | 指定加载数据库前延迟时间。 |
| `-monitor-pause` / `-monitor-resume` | 监测索引变更但不更新结果；暂停后仍继续监测卷变更。 |
| `-monitor-start` / `-monitor-stop` | 开始或停止监测索引变更；停止后将丢失部分索引变更。 |
| `-no-auto-include` | 不自动包含卷。 |
| `-no-db` | 不保存到数据库或不加载 Everything 数据库。 |
| `-read-only` | 以只读模式加载数据库。 |
| `-reindex` | 强制重建数据库。 |
| `-rescan <path>` | 重扫描 FAT 卷、网络驱动器或指定路径下文件夹索引。 |
| `-rescan-all` | 重扫描全部 FAT 卷、网络驱动器或文件夹索引。 |
| `-save-db` / `-save-db-now` | 保存数据库到磁盘；`-save-db-now` 立即保存。 |

## 文件列表选项

| 开关 | 说明 |
|---|---|
| `-create-file-list <filename> <path-list>` | 从分号分隔的路径列表创建文件列表。 |
| `-create-file-list-exclude-files <list>` | 排除匹配分号分隔通配符的文件。 |
| `-create-file-list-exclude-folders <list>` | 排除匹配分号分隔通配符的文件夹。 |
| `-create-file-list-include-only-files <list>` | 仅包含匹配通配符的文件。 |
| `-create-file-list-include-only-folders <list>` | 仅包含匹配通配符的文件夹。 |
| `-create-file-list-no-files` / `-create-file-list-no-folders` / `-create-file-list-no-subfolders` | 不含文件 / 不含文件夹 / 不遍历子文件夹。 |
| `-edit <filename>` | 使用文件列表编辑器打开文件列表。 |
| `-filelist <filename>` | 打开文件列表。 |
| `-filelist-editor` | 打开文件列表编辑器。 |

## ETP 选项

`-admin-server-share-links`、`-connect <user:pass@host:port>`、`-drive-links`、
`-ftp-links`、`-server-share-links`：控制 ETP 连接中使用的链接形式。

## 程序安装选项

`-app-data` / `-no-app-data`、`-create-usn-journal <volume> <max-size-bytes> <allocation-delta-bytes>`、
`-delete-usn-journal <volume>`、`-enable-run-as-admin` / `-disable-run-as-admin`、
`-enable-index-as-admin` / `-disable-index-as-admin`、`-enable-update-notification` / `-disable-update-notification`、
`-install-client-service` / `-uninstall-client-service`、`-install-config <filename>`、
`-install-desktop-shortcut` / `-uninstall-desktop-shortcut`、`-install-efu-association` / `-uninstall-efu-association`、
`-install-folder-context-menu` / `-uninstall-folder-context-menu`、`-install-language <language-id>`、
`-install-quick-launch-shortcut` / `-uninstall-quick-launch-shortcut`、
`-install-run-on-system-startup` / `-uninstall-run-on-system-startup`、`-install-service` / `-uninstall-service`、
`-install-service-pipe-name <name>`、`-install-service-security-descriptor`、
`-install-start-menu-shortcuts` / `-uninstall-start-menu-shortcuts`、`-install-url-protocol` / `-uninstall-url-protocol`、
`-setup`、`-start-client-service` / `-stop-client-service`、`-start-service` / `-stop-service`、`-unsetup`。
安装命令立即返回。

## 通用选项

| 开关 | 说明 |
|---|---|
| `-?` / `-help` / `-h` | 显示帮助。 |
| `-add-config` | 加载配置文件，需重启 Everything 生效。 |
| `-admin` | 以管理员身份运行。 |
| `-config <filename>` | 指定 ini 文件名。 |
| `-debug` / `-debug-log` | 打开调试终端 / 记录调试信息到磁盘。 |
| `-exit` | 退出 Everything。 |
| `-index-as-admin` | 以管理员身份运行额外的索引进程。 |
| `-instance <name>` | 指定 Everything 实例名。 |
| `-language <language-id>` | 选择指定语言。 |
| `-rename` / `-copy-to` / `-move-to <filename1> <...>` | 为指定文件名打开批量重命名工具。 |
| `-rename-list` / `-copy-to-list` / `-move-to-list <file-list.txt>` | 从文本列表读取文件名，启动批量重命名工具。 |
| `-restart` | 重启 Everything。 |
| `-restore-previous-session` / `-restore-session <session.json>` | 恢复上一个会话 / 从 JSON 恢复会话。 |
| `-safemode` | 以禁用插件形式启动。 |
| `-startup` | 后台运行 Everything。 |
| `-svc` | Everything 服务条目。 |
| `-verbose` / `-no-verbose` | 显示全部或简要调试信息。 |
| `-wait` | 返回前等待 Everything 进程退出，与 `-exit` 组合使用。 |

安装向导类开关（`-setup`、`-unsetup`、`-install-*`、`-uninstall-*`）、服务与管理员/索引权限、USN 日志（`-start-service`、`-stop-service`、`-enable-*-as-admin`、`-delete-usn-journal` 等）、配置与调试（`-config`、`-add-config`、`-debug`、`-debug-log`）、文件列表创建（`-create-file-list*`）、重命名/移动/复制（`-rename*`、`-move-to*`、`-copy-to*`）以及会话恢复（`-restore-session*`、`-restore-previous-session`）会改动 Everything 本身的安装、配置、文件或系统状态。插件在 `cli` 与 `show` 的 `options` 中都会拒绝这些开关（包括 `/` 前缀和省略内部短横的写法）；请在 Everything 界面或插件之外自行操作。
