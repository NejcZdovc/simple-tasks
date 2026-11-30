import { parsedToNewTask, parseHelperLine } from '../src/main/voice/protocol'

describe('parseHelperLine', () => {
  it('parses each event type the helper emits', () => {
    expect(parseHelperLine('{"type":"partial","text":"send"}')).toEqual({ type: 'partial', text: 'send' })
    expect(parseHelperLine('{"type":"level","level":0.4}')).toEqual({ type: 'level', level: 0.4 })
    expect(parseHelperLine('{"type":"parsed","source":"model","task":{"title":"Send report","blockers":[]}}')).toEqual({
      type: 'parsed',
      source: 'model',
      task: { title: 'Send report', blockers: [] },
    })
    expect(parseHelperLine('{"type":"error","code":"mic-denied","message":"no"}')).toEqual({
      type: 'error',
      code: 'mic-denied',
      message: 'no',
    })
  })

  it('rejects lines outside the protocol', () => {
    expect(() => parseHelperLine('{"type":"partial"}')).toThrow('Unexpected helper output')
    expect(() => parseHelperLine('{"type":"surprise"}')).toThrow('Unexpected helper output')
    expect(() => parseHelperLine('not json')).toThrow()
  })
})

describe('parsedToNewTask', () => {
  it('maps a parsed draft to a new task, converting the deadline', () => {
    const task = parsedToNewTask(
      { title: 'Send report', deadline: { date: '2026-11-27', time: '15:00' }, category: 'Work', blockers: ['x', ' '] },
      'send report friday 3pm',
    )
    expect(task).toEqual({
      title: 'Send report',
      deadlineAt: new Date(2026, 10, 27, 15, 0).getTime(),
      deadlineHasTime: true,
      categoryName: 'Work',
      blockers: ['x'],
      transcript: 'send report friday 3pm',
    })
  })

  it('falls back to the transcript when the title is empty and leaves the deadline unset', () => {
    const task = parsedToNewTask({ title: ' ', blockers: [] }, 'something to do')
    expect(task).toMatchObject({ title: 'something to do', deadlineAt: null, deadlineHasTime: false })
  })
})
