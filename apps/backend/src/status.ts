import type { Logger } from 'pino'

type Listener = (online: boolean) => void

/**
 * Tells the waiting pages when their meeting starts. A start through the app
 * is told at once; a room someone waits on is also checked in BBB every few
 * seconds, for a start the app did not see (another replica, BBB itself).
 */
export function createStatusHub(deps: {
  logger: Logger
  check: (roomId: string) => Promise<boolean>
  intervalMs?: number
}) {
  const listeners = new Map<string, Set<Listener>>()
  const last = new Map<string, boolean>()

  function notify(roomId: string, online: boolean) {
    last.set(roomId, online)
    for (const listener of listeners.get(roomId) ?? []) listener(online)
  }

  const timer = setInterval(() => {
    for (const roomId of listeners.keys()) {
      deps.check(roomId).then(
        online => {
          if (last.get(roomId) !== online) notify(roomId, online)
        },
        (error: unknown) => {
          deps.logger.warn({ err: error, roomId }, 'meeting check failed')
        }
      )
    }
  }, deps.intervalMs ?? 5000)
  timer.unref()

  return {
    notify,
    subscribe(roomId: string, listener: Listener): () => void {
      let set = listeners.get(roomId)
      if (!set) {
        set = new Set()
        listeners.set(roomId, set)
      }
      set.add(listener)
      return () => {
        set.delete(listener)
        if (set.size === 0) {
          listeners.delete(roomId)
          last.delete(roomId)
        }
      }
    },
    close: () => {
      clearInterval(timer)
    }
  }
}

export type StatusHub = ReturnType<typeof createStatusHub>
