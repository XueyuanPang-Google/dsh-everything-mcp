# Everything search syntax

Everything matches on file and folder **names** and, with `match_path`, on full paths. The same syntax works in the Everything window, in `es.exe`, and in this plugin's `query` argument.

## Words and phrases

| Form | Meaning |
|---|---|
| `report` | Name contains `report` anywhere (case-insensitive by default). |
| `report budget` | Both terms must match (implicit AND), in any order. |
| `"annual report"` | Exact phrase, spaces included. |
| `!draft` | Exclude names containing `draft`. |
| `report !2025` | Names with `report` and without `2025`. |
| `png \| jpg` | Either term (alternation). |
| `*\temp\*` | Wildcards in the name. `?` is one character, `*` any run. |
| `folder\` | Trailing backslash matches folders only. |

## Filters

| Form | Meaning |
|---|---|
| `ext:pdf` | Files with extension `pdf`. |
| `ext:pdf;docx;txt` | Any listed extension. |
| `ext:jpg !ext:thumb` | Extension minus a name term; filters combine with terms. |
| `path:D:\projects` | Full path contains `D:\projects`. |
| `parent:D:\projects\site` | Files and folders directly inside that folder. |
| `size:>100mb` | Size comparison: `>`, `>=`, `<`, `<=`, `=` and KB/MB/GB units. |
| `dm:today` | Date modified: `today`, `yesterday`, `thisweek`, `thismonth`, `thisyear`, `lastweek`, `last7days`, `last30days`, `2026`, `2026-03`, `2026-03-14`, or ranges. |
| `dc:2026`, `da:2026` | Date created, date accessed. |
| `attrib:H` | Attributes: `H` hidden, `S` system, `R` read-only, `D` folder, `A` archive, and `-` to exclude. |
| `run-count:>5` | Everything's launch history, when it records it. |
| `content:budget` | Requires content indexing to be enabled in Everything's options; without it this matches nothing. |
| `regex:^IMG_\d{4}$` | Use the `regex` parameter instead: this plugin passes it as `-r`. |
| `case:` `nocase:` `ww:` `nowholeword:` | Per-query overrides of the case and whole-word settings. |

## Semantics worth remembering

- **AND by default, `|` for OR, `!` for NOT.** Parentheses group subexpressions: `(ext:pdf | ext:docx) !draft`.
- **Filters are terms too.** `ext:pdf budget` means PDFs whose name matches `budget`.
- **Whole words vs substrings.** By default `log` matches `catalog`; add `ww:` or the `match_whole_word` parameter to require a word start/end.
- **Path matching.** With `match_path` (or `-p`), the query applies to the full path, so `src\main` finds nested matches that plain name search misses.
- **Name vs full path.** `node_modules` matches only items whose name contains it; `\node_modules` matches that directory in the full path (and its subtree), so a leading backslash is a quick way to scope to a path fragment without `match_path`.
- **Rolling dates.** `dm:last7days` / `dm:last30days` mean a rolling window and `dm:today` is today; some Everything 1.4 builds interpret bare `dm:7days` differently, so prefer the `lastNdays` form.
- **Empty query returns the entire index.** Bound it.

## Related parameters on this plugin's tools

`match_case`, `match_whole_word`, `match_path`, `regex`, `diacritics`, `path`, `parent`, `folders_only`, `files_only` mirror the Everything switches `-case`, `-whole-words`, `-match-path`, `-regex`, `-diacritics`, `-path`, `-parent`, `/ad`, `/a-d`.
