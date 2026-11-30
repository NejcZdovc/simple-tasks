import { openDatabase } from '../src/main/data/database'
import { TaskStore } from '../src/main/data/task-store'

const DAY = 86_400_000
const NOW = new Date(2026, 10, 25, 10, 0).getTime()

function setup() {
  let now = NOW
  const store = new TaskStore(openDatabase(':memory:'), () => now)
  const advance = (ms: number) => {
    now += ms
  }
  return { store, advance }
}

describe('TaskStore', () => {
  it('orders top tasks by soonest deadline, then oldest undated, and skips done tasks', () => {
    const { store, advance } = setup()
    const undatedOld = store.createTask({ title: 'Undated old' })
    advance(1000)
    const later = store.createTask({ title: 'Later', deadlineAt: NOW + 5 * DAY })
    advance(1000)
    const overdue = store.createTask({ title: 'Overdue', deadlineAt: NOW - DAY })
    advance(1000)
    const undatedNew = store.createTask({ title: 'Undated new' })
    advance(1000)
    const soon = store.createTask({ title: 'Soon', deadlineAt: NOW + DAY })
    advance(1000)
    const done = store.createTask({ title: 'Done', deadlineAt: NOW - 2 * DAY })
    store.setDone(done.id, true)

    expect(store.topTasks(5).map((task) => task.id)).toEqual([
      overdue.id,
      soon.id,
      later.id,
      undatedOld.id,
      undatedNew.id,
    ])
    expect(store.topTasks(2).map((task) => task.title)).toEqual(['Overdue', 'Soon'])
  })

  it('creates a captured task with category and blockers in one go', () => {
    const { store } = setup()
    const task = store.createTask({
      title: '  Send report ',
      categoryName: 'work',
      blockers: ['finance numbers', ' legal '],
      transcript: 'send report, work, blocked on finance numbers and legal',
    })

    expect(task.title).toBe('Send report')
    expect(task.categoryName).toBe('work')
    expect(task.blockers.map((blocker) => blocker.description)).toEqual(['finance numbers', 'legal'])
    expect(task.transcript).toContain('blocked on')
  })

  it('reuses categories case-insensitively and assigns palette colours', () => {
    const { store } = setup()
    const work = store.ensureCategory('Work')
    const again = store.ensureCategory('  WORK ')
    const home = store.ensureCategory('Home')

    expect(again.id).toBe(work.id)
    expect(home.color).not.toBe(work.color)
    expect(store.listCategories().map((category) => category.name)).toEqual(['Home', 'Work'])
  })

  it('filters views: today includes overdue, blocked needs an unresolved blocker', () => {
    const { store } = setup()
    const overdue = store.createTask({ title: 'Overdue', deadlineAt: NOW - DAY })
    const today = store.createTask({ title: 'Today', deadlineAt: NOW + 60_000 })
    const upcoming = store.createTask({ title: 'Upcoming', deadlineAt: NOW + 3 * DAY, blockers: ['vendor'] })
    const undated = store.createTask({ title: 'Undated', blockers: ['approval'] })
    store.setBlockerResolved(store.getTask(undated.id).blockers[0].id, true)

    const ids = (view: Parameters<TaskStore['listTasks']>[0]['view']) =>
      store.listTasks({ view }).map((task) => task.id)

    expect(ids('today')).toEqual([overdue.id, today.id])
    expect(ids('upcoming')).toEqual([upcoming.id])
    expect(ids('no-deadline')).toEqual([undated.id])
    expect(ids('blocked')).toEqual([upcoming.id])
    expect(store.viewCounts()).toEqual({ open: 4, today: 2, upcoming: 1, 'no-deadline': 1, blocked: 1, done: 0 })
  })

  it('marks tasks done and reopens them', () => {
    const { store, advance } = setup()
    const task = store.createTask({ title: 'Ship it' })
    advance(5000)

    const done = store.setDone(task.id, true)
    expect(done.status).toBe('done')
    expect(done.completedAt).toBe(NOW + 5000)
    expect(store.listTasks({ view: 'done' }).map((t) => t.id)).toEqual([task.id])

    const reopened = store.setDone(task.id, false)
    expect(reopened.status).toBe('open')
    expect(reopened.completedAt).toBeNull()
  })

  it('updates only the given fields and validates the title', () => {
    const { store, advance } = setup()
    const category = store.ensureCategory('Home')
    const task = store.createTask({ title: 'Paint fence', notes: 'white' })
    advance(1000)

    const updated = store.updateTask(task.id, {
      deadlineAt: NOW + DAY,
      deadlineHasTime: true,
      categoryId: category.id,
    })
    expect(updated).toMatchObject({ title: 'Paint fence', notes: 'white', deadlineHasTime: true, categoryName: 'Home' })
    expect(updated.updatedAt).toBe(NOW + 1000)

    expect(() => store.updateTask(task.id, { title: '   ' })).toThrow('A task needs a title')
    expect(store.updateTask(task.id, { categoryId: null }).categoryName).toBeNull()
  })

  it('searches title and notes, treating wildcards literally', () => {
    const { store } = setup()
    store.createTask({ title: 'Buy 100% juice' })
    store.createTask({ title: 'Call Ana', notes: 'about the juice order' })
    store.createTask({ title: 'Unrelated' })

    expect(store.listTasks({ view: 'open', search: 'juice' }).map((t) => t.title)).toEqual([
      'Buy 100% juice',
      'Call Ana',
    ])
    expect(store.listTasks({ view: 'open', search: '100%' }).map((t) => t.title)).toEqual(['Buy 100% juice'])
  })

  it('detaches tasks when their category is deleted and cascades blockers with tasks', () => {
    const { store } = setup()
    const task = store.createTask({ title: 'Task', categoryName: 'Temp', blockers: ['x'] })
    store.deleteCategory(task.categoryId!)
    expect(store.getTask(task.id).categoryId).toBeNull()

    store.deleteTask(task.id)
    expect(() => store.getTask(task.id)).toThrow('not found')
    expect(() => store.deleteTask(task.id)).toThrow('not found')
  })
})
