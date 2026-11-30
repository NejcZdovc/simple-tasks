import { type ChildProcess, execFile, spawn } from 'node:child_process'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { app } from 'electron'
import type { VoiceStatus } from '../../shared/types'
import { type HelperEvent, parseHelperLine } from './protocol'

const STDERR_LINES_KEPT = 20

export function helperPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'simple-tasks-voice')
    : path.join(app.getAppPath(), 'build/native/simple-tasks-voice')
}

export function readVoiceStatus(): Promise<VoiceStatus> {
  return new Promise((resolve, reject) => {
    execFile(helperPath(), ['status'], (error, stdout) => {
      if (error) return reject(error)
      const event = parseHelperLine(stdout.trim().split('\n').at(-1) ?? '')
      if (event.type !== 'status') return reject(new Error(`Expected status, got ${event.type}`))
      const { type: _type, ...status } = event
      resolve(status)
    })
  })
}

export interface ListenOptions {
  locale: string
  silenceSeconds: number
  categories: string[]
}

/** One recording session: a `listen` helper process streaming events until it exits. */
export class ListenSession {
  private readonly child: ChildProcess
  private readonly stderr: string[] = []
  private sawError = false

  constructor(options: ListenOptions, onEvent: (event: HelperEvent) => void, onExit: () => void) {
    const args = [
      'listen',
      '--silence',
      String(options.silenceSeconds),
      '--categories',
      JSON.stringify(options.categories),
    ]
    if (options.locale) args.push('--locale', options.locale)

    this.child = spawn(helperPath(), args, { stdio: ['pipe', 'pipe', 'pipe'] })

    createInterface({ input: this.child.stdout! }).on('line', (line) => {
      if (!line.trim()) return
      let event: HelperEvent
      try {
        event = parseHelperLine(line)
      } catch (error) {
        // A protocol mismatch ends this recording with a visible error instead of crashing the main process.
        console.error(error)
        event = { type: 'error', code: 'bad-output', message: (error as Error).message }
        this.cancel()
      }
      if (event.type === 'error') this.sawError = true
      onEvent(event)
    })
    createInterface({ input: this.child.stderr! }).on('line', (line) => {
      this.stderr.push(line)
      if (this.stderr.length > STDERR_LINES_KEPT) this.stderr.shift()
    })

    this.child.on('error', (error) => {
      this.sawError = true
      onEvent({ type: 'error', code: 'helper-missing', message: `Could not start the voice helper: ${error.message}` })
    })
    this.child.on('exit', (code, signal) => {
      if ((code !== 0 || signal) && !this.sawError) {
        console.error('voice helper stderr:\n', this.stderr.join('\n'))
        onEvent({
          type: 'error',
          code: 'helper-crashed',
          message: `Voice helper stopped unexpectedly (${signal ?? `exit ${code}`})`,
        })
      }
      onExit()
    })
  }

  stop() {
    this.send('stop')
  }

  cancel() {
    this.send('cancel')
  }

  private send(command: string) {
    if (this.child.stdin?.writable) this.child.stdin.write(`${command}\n`)
  }
}
