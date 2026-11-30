import { errorMessage, h } from '../dom'

const container = () => document.getElementById('toasts')!

export function showToast(message: string, tone: 'info' | 'error' = 'info') {
  const toast = h(
    'div',
    {
      class: `max-w-[360px] px-3 py-2 rounded-sm border text-[12px] shadow-lg ${
        tone === 'error' ? 'bg-[#3a1f1f] border-red/40 text-red' : 'bg-bg-card border-border text-text-primary'
      }`,
      role: tone === 'error' ? 'alert' : 'status',
    },
    message,
  )
  container().append(toast)
  setTimeout(() => toast.remove(), tone === 'error' ? 6000 : 3000)
}

/** Runs an IPC call and reports failure to the user; rethrows so callers can stop their own flow. */
export async function attempt<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    showToast(errorMessage(error), 'error')
    throw error
  }
}
