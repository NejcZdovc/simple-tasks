import { deadlineToMs, describeDeadline, msToDeadlineParts } from '../src/shared/deadline'

const at = (day: number, hour = 10, minute = 0) => new Date(2026, 10, day, hour, minute).getTime()
const NOW = at(25) // Wednesday 25 Nov 2026, 10:00

describe('deadlineToMs / msToDeadlineParts', () => {
  it('puts date-only deadlines at the end of the local day', () => {
    const ms = deadlineToMs({ date: '2026-11-27', time: null })
    expect(new Date(ms).getHours()).toBe(23)
    expect(msToDeadlineParts(ms, false)).toEqual({ date: '2026-11-27', time: null })
  })

  it('round-trips a timed deadline', () => {
    const ms = deadlineToMs({ date: '2026-12-03', time: '15:30' })
    expect(msToDeadlineParts(ms, true)).toEqual({ date: '2026-12-03', time: '15:30' })
  })

  it('rejects malformed input', () => {
    expect(() => deadlineToMs({ date: '27/11/2026', time: null })).toThrow('Invalid deadline date')
    expect(() => deadlineToMs({ date: '2026-11-27', time: '3pm' })).toThrow('Invalid deadline time')
  })
})

describe('describeDeadline', () => {
  const endOf = (day: number) => deadlineToMs({ date: `2026-11-${day}`, time: null })

  it.each([
    [endOf(25), false, 'Today', 'today'],
    [at(25, 15), true, 'Today 15:00', 'today'],
    [at(25, 9), true, 'Overdue 09:00', 'overdue'],
    [endOf(24), false, 'Yesterday', 'overdue'],
    [endOf(22), false, '3d overdue', 'overdue'],
    [endOf(26), false, 'Tomorrow', 'soon'],
    [at(27, 9, 5), true, 'Fri 09:05', 'soon'],
    [deadlineToMs({ date: '2026-12-09', time: null }), false, 'Dec 9', 'later'],
    [deadlineToMs({ date: '2027-01-04', time: null }), false, 'Jan 4, 2027', 'later'],
  ])('%#: %s → %s', (ms, hasTime, label, tone) => {
    expect(describeDeadline(ms, hasTime, NOW)).toEqual({ label, tone })
  })
})
