# opencode-pm-kanban

An [OpenCode](https://github.com/anomalyco/opencode) plugin that adds a `/pm` **Kanban** command, backed by its **own SQLite database** (not OpenCode's session DB).

## Install

```sh
opencode plugin add github:florenz-ramos/opencode-pm-kanban
# or, without installing:
#   put index.ts in ~/.config/opencode/plugins/pm.ts
```

Then restart OpenCode. `/pm` (and `/pm-*` aliases) appear in the `/` menu.

## Usage

| Command | Action |
|---|---|
| `/pm` · `/pm board` | show Kanban board (TODO / DOING / DONE) |
| `/pm add <title> [--status todo\|doing\|done]` | add card |
| `/pm move <id> <status>` | move card |
| `/pm start <id>` · `/pm done <id>` · `/pm reset <id>` | move to doing / done / todo |
| `/pm note <id> <text>` | append note |
| `/pm rename <id> <title>` | rename |
| `/pm rm <id>` | delete |
| `/pm help` | in-session help |

Discoverable aliases are also registered: `/pm-board`, `/pm-add`, `/pm-move`, `/pm-start`, `/pm-done`, `/pm-reset`, `/pm-note`, `/pm-rename`, `/pm-rm`, `/pm-help`.

Status aliases: `backlog`/`open`/`new`→todo, `wip`/`in-progress`/`active`→doing, `finished`/`closed`/`complete`→done.

## Storage

SQLite at `$PM_DB_PATH`, default `~/.local/share/opencode-pm-kanban/pm.db` (via `node:path`, so it works on Linux, macOS, and Windows; set `PM_DB_PATH` to any path, e.g. `C:\Users\me\kanban\pm.db` on Windows). Inspect with:

```sh
sqlite3 "$PM_DB_PATH" 'select id,title,status from cards order by id'
```

Schema: `cards(id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, status TEXT CHECK(status IN('todo','doing','done')), notes TEXT, created_at TEXT, updated_at TEXT)`.

## License

MIT
