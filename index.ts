import { DatabaseSync } from "node:sqlite"
import { mkdirSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"

// /pm — Kanban project management in a SEPARATE SQLite database (not opencode's own DB).
// DB path: env PM_DB_PATH, default <home>/.local/share/opencode-pm-kanban/pm.db

const DB_PATH = process.env.PM_DB_PATH ?? join(homedir(), ".local", "share", "opencode-pm-kanban", "pm.db")
const STATUSES = ["todo", "doing", "done"] as const
type Status = (typeof STATUSES)[number]

const ALIASES: Record<string, Status> = {
  backlog: "todo", open: "todo", new: "todo", reset: "todo", reopen: "todo", todo: "todo",
  start: "doing", started: "doing", doing: "doing", wip: "doing", "in-progress": "doing",
  inprogress: "doing", "in progress": "doing", active: "doing", progress: "doing",
  done: "done", finish: "done", finished: "done", complete: "done", completed: "done",
  close: "done", closed: "done", shipped: "done",
}

function db() {
  mkdirSync(dirname(DB_PATH), { recursive: true })
  const d = new DatabaseSync(DB_PATH)
  d.exec(`
    CREATE TABLE IF NOT EXISTS cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','doing','done')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `)
  return d
}

const now = () => new Date().toISOString()

function normStatus(s: string | undefined, fallback: Status = "todo"): Status | null {
  if (!s) return fallback
  return ALIASES[s.toLowerCase()] ?? (STATUSES.includes(s.toLowerCase() as Status) ? (s.toLowerCase() as Status) : null)
}

function board(d: DatabaseSync): string {
  const rows = d.prepare("SELECT id, title, status, notes FROM cards ORDER BY id").all() as {
    id: number; title: string; status: Status; notes: string
  }[]
  const out: string[] = ["PM Kanban — " + DB_PATH, ""]
  for (const col of STATUSES) {
    const items = rows.filter((r) => r.status === col)
    out.push(col.toUpperCase() + " (" + items.length + ")")
    if (items.length === 0) out.push("  (empty)")
    for (const r of items) {
      out.push("  #" + r.id + " " + r.title + (r.notes ? "  — " + r.notes : ""))
    }
    out.push("")
  }
  out.push("usage: /pm add <title> [--status todo|doing|done] | /pm move <id> <status> | /pm done <id> | /pm start <id> | /pm note <id> <text> | /pm rename <id> <title> | /pm rm <id> | /pm board | /pm help")
  return out.join("\n")
}

const HELP = [
  "PM Kanban — separate SQLite db at " + DB_PATH,
  "",
  "/pm                         show Kanban board",
  "/pm board                   show Kanban board",
  "/pm add <title> [--status todo|doing|done]   add card (default todo)",
  "/pm move <id> <status>      move card between todo / doing / done",
  "/pm start <id>              move card to doing",
  "/pm done <id>               move card to done",
  "/pm reset <id>              move card back to todo",
  "/pm note <id> <text>        append note to card",
  "/pm rename <id> <title>     rename card",
  "/pm rm <id>                 delete card",
  "/pm help                    this help",
].join("\n")

function stripStatusFlag(args: string[]): { rest: string[]; status: string | undefined } {
  const rest: string[] = []
  let status: string | undefined
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === "--status" || a === "-s") { status = args[++i]; continue }
    if (a.startsWith("--status=")) { status = a.slice("--status=".length); continue }
    rest.push(a)
  }
  return { rest, status }
}

function run(raw: string): string {
  const trimmed = raw.trim().replace(/^\/pm\b/i, "").trim()
  const args = trimmed.length ? trimmed.split(/\s+/) : []
  const op = (args.shift() ?? "board").toLowerCase()
  const d = db()
  try {
    if (op === "help" || op === "--help" || op === "-h") return HELP
    if (op === "board" || op === "list" || op === "ls" || op === "show") return board(d)

    if (op === "add" || op === "new" || op === "create") {
      const { rest, status } = stripStatusFlag(args)
      const title = rest.join(" ").trim()
      if (!title) return "usage: /pm add <title> [--status todo|doing|done]"
      const st = normStatus(status, "todo")
      if (!st) return "unknown status: " + status + " (use todo|doing|done)"
      const t = now()
      const info = d.prepare("INSERT INTO cards (title, status, notes, created_at, updated_at) VALUES (?, ?, '', ?, ?)").run(title, st, t, t)
      return "added #" + String(info.lastInsertRowid) + " " + title + " [" + st + "]\n\n" + board(d)
    }

    if (op === "move" || op === "mv" || op === "set") {
      const id = Number(args[0]); const st = normStatus(args[1])
      if (!id || !st) return "usage: /pm move <id> <todo|doing|done>"
      const r = d.prepare("UPDATE cards SET status=?, updated_at=? WHERE id=?").run(st, now(), id)
      if (r.changes === 0) return "no card #" + id + "\n\n" + board(d)
      return "moved #" + id + " -> " + st + "\n\n" + board(d)
    }

    if (op === "start" || op === "done" || op === "finish" || op === "reset" || op === "reopen") {
      const id = Number(args[0])
      if (!id) return "usage: /pm " + op + " <id>"
      const st: Status = op === "start" ? "doing" : op === "done" || op === "finish" ? "done" : "todo"
      const r = d.prepare("UPDATE cards SET status=?, updated_at=? WHERE id=?").run(st, now(), id)
      if (r.changes === 0) return "no card #" + id + "\n\n" + board(d)
      return "moved #" + id + " -> " + st + "\n\n" + board(d)
    }

    if (op === "note" || op === "comment") {
      const id = Number(args.shift())
      const text = args.join(" ").trim()
      if (!id || !text) return "usage: /pm note <id> <text>"
      const r = d.prepare("UPDATE cards SET notes=CASE WHEN notes='' THEN ? ELSE notes || char(10) || ? END, updated_at=? WHERE id=?").run(text, text, now(), id)
      if (r.changes === 0) return "no card #" + id + "\n\n" + board(d)
      return "noted #" + id + "\n\n" + board(d)
    }

    if (op === "rename" || op === "edit" || op === "title") {
      const id = Number(args.shift()); const title = args.join(" ").trim()
      if (!id || !title) return "usage: /pm rename <id> <title>"
      const r = d.prepare("UPDATE cards SET title=?, updated_at=? WHERE id=?").run(title, now(), id)
      if (r.changes === 0) return "no card #" + id + "\n\n" + board(d)
      return "renamed #" + id + "\n\n" + board(d)
    }

    if (op === "rm" || op === "remove" || op === "delete" || op === "del") {
      const id = Number(args[0]); if (!id) return "usage: /pm rm <id>"
      const r = d.prepare("DELETE FROM cards WHERE id=?").run(id)
      if (r.changes === 0) return "no card #" + id + "\n\n" + board(d)
      return "deleted #" + id + "\n\n" + board(d)
    }

    return "unknown /pm op: " + op + "\n\n" + HELP
  } finally {
    d.close()
  }
}

async function emit(ctx: any, input: any, result: string) {
  try {
    await ctx.session.synthetic({ sessionID: input.sessionID, text: result, resume: true })
  } catch {}
}

export default {
  id: "pm-kanban",
  async setup(ctx: any) {
    const handler = (transform: (text: string) => string) => async (input: any) => {
      let result: string
      try {
        result = run(transform(input?.prompt?.text ?? ""))
      } catch (err) {
        result = "pm error: " + (err instanceof Error ? err.message : String(err))
      }
      await emit(ctx, input, result)
    }
    await ctx.command.transform((editor: any) => {
      editor.add({ name: "pm", description: "Kanban board; ops: add|move|start|done|reset|note|rename|rm|board|help (separate SQLite db)", execute: handler((t) => t) })
      editor.add({ name: "pm-board", description: "/pm board", execute: handler(() => "board") })
      editor.add({ name: "pm-add", description: "/pm add <title> [--status todo|doing|done]", execute: handler((t) => "add " + t) })
      editor.add({ name: "pm-move", description: "/pm move <id> <todo|doing|done>", execute: handler((t) => "move " + t) })
      editor.add({ name: "pm-start", description: "/pm start <id>", execute: handler((t) => "start " + t) })
      editor.add({ name: "pm-done", description: "/pm done <id>", execute: handler((t) => "done " + t) })
      editor.add({ name: "pm-reset", description: "/pm reset <id>", execute: handler((t) => "reset " + t) })
      editor.add({ name: "pm-note", description: "/pm note <id> <text>", execute: handler((t) => "note " + t) })
      editor.add({ name: "pm-rename", description: "/pm rename <id> <title>", execute: handler((t) => "rename " + t) })
      editor.add({ name: "pm-rm", description: "/pm rm <id>", execute: handler((t) => "rm " + t) })
      editor.add({ name: "pm-help", description: "/pm help", execute: handler(() => "help") })
    })
  },
}
