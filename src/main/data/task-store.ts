import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { endOfToday } from '../../shared/deadline'
import { CATEGORY_COLORS } from '../../shared/palette'
import type { Blocker, Category, NewTask, Task, TaskPatch, TaskQuery, TaskView, ViewCounts } from '../../shared/types'

interface TaskRow {
  id: number
  title: string
  notes: string
  status: 'open' | 'done'
  deadline_at: number | null
  deadline_has_time: number
  category_id: number | null
  category_name: string | null
  category_color: string | null
  transcript: string | null
  created_at: number
  updated_at: number
  completed_at: number | null
}

interface BlockerRow {
  id: number
  task_id: number
  description: string
  resolved_at: number | null
  created_at: number
}

const TASK_COLUMNS = `
  t.id, t.title, t.notes, t.status, t.deadline_at, t.deadline_has_time, t.category_id,
  c.name AS category_name, c.color AS category_color, t.transcript, t.created_at, t.updated_at, t.completed_at
`
const FROM_TASKS = 'FROM tasks t LEFT JOIN categories c ON c.id = t.category_id'
/** Soonest deadline first (overdue at the top), then tasks without a deadline, oldest first. */
const OPEN_ORDER = 'ORDER BY t.deadline_at IS NULL, t.deadline_at, t.created_at, t.id'
const HAS_OPEN_BLOCKER = 'EXISTS (SELECT 1 FROM blockers b WHERE b.task_id = t.id AND b.resolved_at IS NULL)'

function viewCondition(view: TaskView, now: number): { sql: string; params: SQLInputValue[] } {
  switch (view) {
    case 'open':
      return { sql: "t.status = 'open'", params: [] }
    case 'today':
      return { sql: "t.status = 'open' AND t.deadline_at <= ?", params: [endOfToday(now)] }
    case 'upcoming':
      return { sql: "t.status = 'open' AND t.deadline_at > ?", params: [endOfToday(now)] }
    case 'no-deadline':
      return { sql: "t.status = 'open' AND t.deadline_at IS NULL", params: [] }
    case 'blocked':
      return { sql: `t.status = 'open' AND ${HAS_OPEN_BLOCKER}`, params: [] }
    case 'done':
      return { sql: "t.status = 'done'", params: [] }
  }
}

function toBlocker(row: BlockerRow): Blocker {
  return {
    id: row.id,
    taskId: row.task_id,
    description: row.description,
    resolvedAt: row.resolved_at,
    createdAt: row.created_at,
  }
}

export class TaskStore {
  constructor(
    private readonly db: DatabaseSync,
    private readonly clock: () => number = Date.now,
  ) {}

  listTasks(query: TaskQuery): Task[] {
    const condition = viewCondition(query.view, this.clock())
    const clauses = [condition.sql]
    const params = [...condition.params]

    if (query.categoryId !== undefined) {
      clauses.push('t.category_id = ?')
      params.push(query.categoryId)
    }
    const search = query.search?.trim()
    if (search) {
      clauses.push("(t.title LIKE ? ESCAPE '\\' OR t.notes LIKE ? ESCAPE '\\')")
      const pattern = `%${search.replace(/[\\%_]/g, '\\$&')}%`
      params.push(pattern, pattern)
    }

    const order = query.view === 'done' ? 'ORDER BY t.completed_at DESC, t.id DESC' : OPEN_ORDER
    const sql = `SELECT ${TASK_COLUMNS} ${FROM_TASKS} WHERE ${clauses.join(' AND ')} ${order}`
    return this.hydrate(this.db.prepare(sql).all(...params) as unknown as TaskRow[])
  }

  topTasks(limit: number): Task[] {
    const sql = `SELECT ${TASK_COLUMNS} ${FROM_TASKS} WHERE t.status = 'open' ${OPEN_ORDER} LIMIT ?`
    return this.hydrate(this.db.prepare(sql).all(limit) as unknown as TaskRow[])
  }

  viewCounts(): ViewCounts {
    const views: TaskView[] = ['open', 'today', 'upcoming', 'no-deadline', 'blocked', 'done']
    const now = this.clock()
    const entries = views.map((view) => {
      const condition = viewCondition(view, now)
      const row = this.db.prepare(`SELECT COUNT(*) AS n FROM tasks t WHERE ${condition.sql}`).get(...condition.params)
      return [view, (row as { n: number }).n] as const
    })
    return Object.fromEntries(entries) as ViewCounts
  }

  getTask(id: number): Task {
    const row = this.db.prepare(`SELECT ${TASK_COLUMNS} ${FROM_TASKS} WHERE t.id = ?`).get(id)
    if (!row) throw new Error(`Task ${id} not found`)
    return this.hydrate([row as unknown as TaskRow])[0]
  }

  createTask(input: NewTask): Task {
    const now = this.clock()
    const title = input.title.trim()
    if (!title) throw new Error('A task needs a title')

    return this.transaction(() => {
      const categoryId = input.categoryName ? this.ensureCategory(input.categoryName).id : null
      const result = this.db
        .prepare(
          `INSERT INTO tasks (title, notes, deadline_at, deadline_has_time, category_id, transcript, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          title,
          input.notes ?? '',
          input.deadlineAt ?? null,
          input.deadlineHasTime ? 1 : 0,
          categoryId,
          input.transcript ?? null,
          now,
          now,
        )
      const taskId = Number(result.lastInsertRowid)
      for (const description of input.blockers ?? []) this.insertBlocker(taskId, description, now)
      return this.getTask(taskId)
    })
  }

  updateTask(id: number, patch: TaskPatch): Task {
    const columns: Record<keyof TaskPatch, string> = {
      title: 'title',
      notes: 'notes',
      deadlineAt: 'deadline_at',
      deadlineHasTime: 'deadline_has_time',
      categoryId: 'category_id',
    }
    if (patch.title !== undefined && !patch.title.trim()) throw new Error('A task needs a title')

    const sets: string[] = []
    const params: SQLInputValue[] = []
    for (const key of Object.keys(columns) as (keyof TaskPatch)[]) {
      const value = patch[key]
      if (value === undefined) continue
      sets.push(`${columns[key]} = ?`)
      params.push(typeof value === 'boolean' ? Number(value) : key === 'title' ? String(value).trim() : value)
    }
    if (sets.length === 0) return this.getTask(id)

    sets.push('updated_at = ?')
    params.push(this.clock(), id)
    this.mustChange(this.db.prepare(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`).run(...params), 'Task', id)
    return this.getTask(id)
  }

  setDone(id: number, done: boolean): Task {
    const now = this.clock()
    const result = this.db
      .prepare('UPDATE tasks SET status = ?, completed_at = ?, updated_at = ? WHERE id = ?')
      .run(done ? 'done' : 'open', done ? now : null, now, id)
    this.mustChange(result, 'Task', id)
    return this.getTask(id)
  }

  deleteTask(id: number): void {
    this.mustChange(this.db.prepare('DELETE FROM tasks WHERE id = ?').run(id), 'Task', id)
  }

  addBlocker(taskId: number, description: string): Task {
    this.insertBlocker(taskId, description, this.clock())
    this.touch(taskId)
    return this.getTask(taskId)
  }

  setBlockerResolved(blockerId: number, resolved: boolean): Task {
    const taskId = this.blockerTaskId(blockerId)
    this.db.prepare('UPDATE blockers SET resolved_at = ? WHERE id = ?').run(resolved ? this.clock() : null, blockerId)
    this.touch(taskId)
    return this.getTask(taskId)
  }

  deleteBlocker(blockerId: number): Task {
    const taskId = this.blockerTaskId(blockerId)
    this.db.prepare('DELETE FROM blockers WHERE id = ?').run(blockerId)
    this.touch(taskId)
    return this.getTask(taskId)
  }

  listCategories(): Category[] {
    const rows = this.db
      .prepare(
        `SELECT c.id, c.name, c.color,
           (SELECT COUNT(*) FROM tasks t WHERE t.category_id = c.id AND t.status = 'open') AS open_count
         FROM categories c ORDER BY c.name COLLATE NOCASE`,
      )
      .all() as unknown as { id: number; name: string; color: string; open_count: number }[]
    return rows.map((row) => ({ id: row.id, name: row.name, color: row.color, openCount: row.open_count }))
  }

  /** Finds a category by name (case-insensitive) or creates it with the next palette colour. */
  ensureCategory(name: string): Category {
    const trimmed = name.trim()
    if (!trimmed) throw new Error('A category needs a name')
    const existing = this.listCategories().find((category) => category.name.toLowerCase() === trimmed.toLowerCase())
    if (existing) return existing

    const count = (this.db.prepare('SELECT COUNT(*) AS n FROM categories').get() as { n: number }).n
    const color = CATEGORY_COLORS[count % CATEGORY_COLORS.length]
    const result = this.db
      .prepare('INSERT INTO categories (name, color, created_at) VALUES (?, ?, ?)')
      .run(trimmed, color, this.clock())
    return { id: Number(result.lastInsertRowid), name: trimmed, color, openCount: 0 }
  }

  updateCategory(id: number, patch: { name?: string; color?: string }): void {
    if (patch.name !== undefined) {
      const name = patch.name.trim()
      if (!name) throw new Error('A category needs a name')
      this.mustChange(this.db.prepare('UPDATE categories SET name = ? WHERE id = ?').run(name, id), 'Category', id)
    }
    if (patch.color !== undefined) {
      const result = this.db.prepare('UPDATE categories SET color = ? WHERE id = ?').run(patch.color, id)
      this.mustChange(result, 'Category', id)
    }
  }

  deleteCategory(id: number): void {
    this.mustChange(this.db.prepare('DELETE FROM categories WHERE id = ?').run(id), 'Category', id)
  }

  private hydrate(rows: TaskRow[]): Task[] {
    if (rows.length === 0) return []
    const ids = rows.map((row) => row.id)
    const blockerRows = this.db
      .prepare(`SELECT * FROM blockers WHERE task_id IN (${ids.map(() => '?').join(',')}) ORDER BY created_at, id`)
      .all(...ids) as unknown as BlockerRow[]

    const blockersByTask = new Map<number, Blocker[]>()
    for (const row of blockerRows) {
      const list = blockersByTask.get(row.task_id) ?? []
      list.push(toBlocker(row))
      blockersByTask.set(row.task_id, list)
    }

    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      notes: row.notes,
      status: row.status,
      deadlineAt: row.deadline_at,
      deadlineHasTime: row.deadline_has_time === 1,
      categoryId: row.category_id,
      categoryName: row.category_name,
      categoryColor: row.category_color,
      blockers: blockersByTask.get(row.id) ?? [],
      transcript: row.transcript,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      completedAt: row.completed_at,
    }))
  }

  private insertBlocker(taskId: number, description: string, now: number) {
    const trimmed = description.trim()
    if (!trimmed) throw new Error('A blocker needs a description')
    this.db
      .prepare('INSERT INTO blockers (task_id, description, created_at) VALUES (?, ?, ?)')
      .run(taskId, trimmed, now)
  }

  private blockerTaskId(blockerId: number): number {
    const row = this.db.prepare('SELECT task_id FROM blockers WHERE id = ?').get(blockerId)
    if (!row) throw new Error(`Blocker ${blockerId} not found`)
    return (row as { task_id: number }).task_id
  }

  private touch(taskId: number) {
    this.db.prepare('UPDATE tasks SET updated_at = ? WHERE id = ?').run(this.clock(), taskId)
  }

  private mustChange(result: { changes: number | bigint }, kind: string, id: number) {
    if (Number(result.changes) === 0) throw new Error(`${kind} ${id} not found`)
  }

  private transaction<T>(work: () => T): T {
    this.db.exec('BEGIN')
    try {
      const value = work()
      this.db.exec('COMMIT')
      return value
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }
}
