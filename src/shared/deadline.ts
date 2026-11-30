const DAY_MS = 86_400_000
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export type DeadlineTone = 'overdue' | 'today' | 'soon' | 'later'

export interface DeadlineParts {
  /** `YYYY-MM-DD` in local time. */
  date: string
  /** `HH:mm` in local time, or null for a date-only deadline. */
  time: string | null
}

const pad = (value: number) => String(value).padStart(2, '0')

function startOfDay(ms: number): number {
  const date = new Date(ms)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

/** Calendar days from `from` to `to` in local time; DST-safe because both are rounded to midnight. */
function dayDiff(from: number, to: number): number {
  return Math.round((startOfDay(to) - startOfDay(from)) / DAY_MS)
}

export function deadlineToMs({ date, time }: DeadlineParts): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!match) throw new Error(`Invalid deadline date: ${date}`)
  const [year, month, day] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])]

  if (time === null) return new Date(year, month, day, 23, 59, 59, 999).getTime()

  const clock = /^(\d{2}):(\d{2})$/.exec(time)
  if (!clock) throw new Error(`Invalid deadline time: ${time}`)
  return new Date(year, month, day, Number(clock[1]), Number(clock[2])).getTime()
}

export function msToDeadlineParts(ms: number, hasTime: boolean): DeadlineParts {
  const date = new Date(ms)
  return {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: hasTime ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : null,
  }
}

export function isOverdue(ms: number, now: number = Date.now()): boolean {
  return ms < now
}

export function describeDeadline(
  ms: number,
  hasTime: boolean,
  now: number = Date.now(),
): { label: string; tone: DeadlineTone } {
  const date = new Date(ms)
  const days = dayDiff(now, ms)
  const clock = hasTime ? ` ${pad(date.getHours())}:${pad(date.getMinutes())}` : ''

  if (isOverdue(ms, now)) {
    if (days === 0) return { label: `Overdue${clock}`, tone: 'overdue' }
    if (days === -1) return { label: 'Yesterday', tone: 'overdue' }
    return { label: `${-days}d overdue`, tone: 'overdue' }
  }
  if (days === 0) return { label: `Today${clock}`, tone: 'today' }
  if (days === 1) return { label: `Tomorrow${clock}`, tone: 'soon' }
  if (days < 7) return { label: `${WEEKDAYS[date.getDay()]}${clock}`, tone: 'soon' }

  const sameYear = date.getFullYear() === new Date(now).getFullYear()
  const day = `${MONTHS[date.getMonth()]} ${date.getDate()}${sameYear ? '' : `, ${date.getFullYear()}`}`
  return { label: `${day}${clock}`, tone: 'later' }
}

export function endOfToday(now: number = Date.now()): number {
  return startOfDay(now) + DAY_MS - 1
}
