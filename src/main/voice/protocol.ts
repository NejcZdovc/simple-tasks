import { deadlineToMs } from '../../shared/deadline'
import type { NewTask, VoiceStatus } from '../../shared/types'

export interface ParsedTask {
  title: string
  deadline?: { date: string; time?: string }
  category?: string
  blockers: string[]
}

export type HelperEvent =
  | { type: 'ready' }
  | { type: 'level'; level: number }
  | { type: 'partial'; text: string }
  | { type: 'transcript'; text: string }
  | { type: 'parsed'; task: ParsedTask; source: 'model' | 'rules' }
  | { type: 'warning'; code: string; message: string }
  | { type: 'error'; code: string; message: string }
  | ({ type: 'status' } & VoiceStatus)

const isString = (value: unknown): value is string => typeof value === 'string'

/** Parses one stdout line from the Swift helper, rejecting anything outside the protocol. */
export function parseHelperLine(line: string): HelperEvent {
  const event = JSON.parse(line) as Record<string, unknown>
  const fail = () => new Error(`Unexpected helper output: ${line}`)

  switch (event.type) {
    case 'ready':
      return { type: 'ready' }
    case 'level':
      if (typeof event.level !== 'number') throw fail()
      return { type: 'level', level: event.level }
    case 'partial':
    case 'transcript':
      if (!isString(event.text)) throw fail()
      return { type: event.type, text: event.text }
    case 'parsed': {
      const task = event.task as Record<string, unknown> | undefined
      if (!task || !isString(task.title) || !Array.isArray(task.blockers)) throw fail()
      if (event.source !== 'model' && event.source !== 'rules') throw fail()
      return { type: 'parsed', task: task as unknown as ParsedTask, source: event.source }
    }
    case 'warning':
    case 'error':
      if (!isString(event.code) || !isString(event.message)) throw fail()
      return { type: event.type, code: event.code, message: event.message }
    case 'status':
      if (
        typeof event.modelAvailable !== 'boolean' ||
        !Array.isArray(event.locales) ||
        !isString(event.defaultLocale)
      ) {
        throw fail()
      }
      return {
        type: 'status',
        modelAvailable: event.modelAvailable,
        locales: event.locales.filter(isString),
        defaultLocale: event.defaultLocale,
      }
    default:
      throw fail()
  }
}

export function parsedToNewTask(parsed: ParsedTask, transcript: string): NewTask {
  const deadline = parsed.deadline
  return {
    title: parsed.title.trim() || transcript,
    deadlineAt: deadline ? deadlineToMs({ date: deadline.date, time: deadline.time ?? null }) : null,
    deadlineHasTime: Boolean(deadline?.time),
    categoryName: parsed.category ?? null,
    blockers: parsed.blockers.filter((blocker) => blocker.trim()),
    transcript,
  }
}
