---
name: everything-search
description: Find files and folders on this Windows machine through the Everything index — whole-disk filename lookups, result counts, and CSV/TSV exports — using the mcp__everything__ tools. Use it whenever a search must cover more than one project directory, or when the answer is "does this file exist anywhere".
whenToUse: The user asks where a file is, whether a file exists, what files of a kind are on the machine, how many there are or how much space they take, or wants a list exported; or a task needs a whole-disk filename sweep that glob cannot cover. Skip it for reading file contents, non-Windows hosts, or paths outside indexed volumes.
---

# Everything index search

`Everything` (voidtools) keeps a continuously updated index of file and folder **names** on every indexed volume. This skill's MCP server queries that index through Everything's command-line interface (`es.exe`), which talks to Everything over IPC, so a whole-disk lookup returns in milliseconds instead of walking directories.

Two consequences shape every call:

- **Names only.** The index stores paths, sizes, and timestamps. It does not search inside files; use `grep` for content.
- **Indexed volumes only.** A path that Everything does not index is invisible. When a result the user expects is missing, check `mcp__everything__status` and confirm the volume is indexed before concluding the file does not exist.

## Tools

| Tool | Use it for |
|---|---|
| `mcp__everything__search` | The main lookup: query text plus filters, columns, sorting, paging. |
| `mcp__everything__count` | How many matches, optionally their combined size — no listing cost. |
| `mcp__everything__export` | Write matches to a CSV/TSV/TXT/EFU/M3U file for the user. |
| `mcp__everything__show` | Put the search on screen in the Everything window, or drive its window and layout. |
| `mcp__everything__cli` | Documented Everything.exe switches this server does not wrap: reindex, database save, `-exit`, window and search options. Installation, service, admin, config, file-list creation, rename/copy and session-restore switches are refused. |
| `mcp__everything__status` | Is Everything running and reachable, and which versions are in play. |

## Reading results

`search` prints a `#` comment header and then TSV: a column header row, then one row per match. `full_path` (the default and only default column) is unquoted TSV text, so a path never needs unescaping.

```
# Everything search: report ext:pdf
# total=214 returned=100 offset=0
Filename
C:\Users\me\Documents\report.pdf
```

- `total` is the true match count; `returned` is capped by `max_results` (default 50) and by an 8000-character output budget that only drops whole rows. Page with the continuation `offset` printed in the header (`offset + returned`); if a row did not fit, reduce `columns` or `max_results`, or use `export`.
- Ask for only the columns you need: `size`, `date_modified`, and friends cost nothing extra but make rows wider.
- Prefer `count` over `search` when the number, not the list, is the answer.

## When Everything is missing or not running

`search`, `count`, and `export` fail with an IPC error when Everything is unavailable. Check `mcp__everything__status` first:

- `everything_installed: no` — Everything is not installed (or is in a non-standard folder). Tell the user to download and install it from <https://www.voidtools.com/downloads/>, start it once, then retry. Do not suggest `["-startup"]` before it is installed; if it is installed in a custom folder, set `EVERYTHING_EXE_PATH`.
- `everything_installed: yes` and `everything_running: no` — start it with `mcp__everything__cli` and `args: ["-startup"]`, or open Everything from the Start menu, then retry.

Do not fall back to a filesystem walk before checking `mcp__everything__status`.

## Recipes

Find a tool wherever it lives:

```
search  { "query": "es.exe", "max_results": 10 }
```

Everything of one kind, newest first, with sizes:

```
search  { "query": "ext:log", "columns": ["full_path", "size", "date_modified"], "sort": "date_modified", "sort_descending": true, "max_results": 20 }
```

Inside one folder tree only, files not folders:

```
search  { "query": "*", "path": "D:\\projects\\site", "files_only": true, "max_results": 50 }
```

Recently modified files over a rolling window (prefer `dm:lastNdays` or `dm:today` over bare `dm:7days`, whose meaning differs in some Everything 1.4 builds):

```
search  { "query": "dm:last7days ext:pdf", "sort": "date_modified", "sort_descending": true, "max_results": 20 }
```

Space used by a file kind, without listing thousands of rows:

```
count   { "query": "ext:psd", "total_size": true }
```

Hand the user a list:

```
export  { "query": "ext:csv dm:thisyear", "output_path": "D:\\reports\\csv-2026.tsv", "format": "tsv", "columns": ["full_path", "size", "date_modified"] }
```

Show the user instead of telling them:

```
show    { "query": "budget ext:xlsx", "options": ["-new-window", "-maximize", "-details"] }
```

## Query syntax

Everything's own syntax is rich and is documented in `references/query-syntax.md` (operators, `ext:`, `path:`, `size:`, `dm:`, `content:`, quoting, negation, alternation, wildcards). Read it when a query needs more than plain words, and prefer its operators over post-filtering results yourself.

For window and database switches — the per-tool `options` escape hatch and `mcp__everything__cli` — the complete Everything.exe reference is `references/everything-cli.md`.

## Limitations

- Windows only; both the index and the IPC calls are Windows facilities.
- Search is case-insensitive and ignores diacritics by default; `match_case` and `diacritics` turn that off.
- An empty query matches everything in the index. Always bound it with `max_results`, `path`, or a real term.
- `show` and `cli` act on the user's desktop: they can open windows, and `cli` can reindex or exit Everything. Say what you are about to change before running one.
