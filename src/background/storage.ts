import type { Config, LogEntry, State } from '../shared/types'
import { DEFAULT_CONFIG, DEFAULT_STATE } from '../shared/defaults'

const LOG_MAX = 200
let stateWriteQueue: Promise<void> = Promise.resolve()

export async function getConfig(): Promise<Config> {
  const { config } = await chrome.storage.local.get('config')
  return { ...DEFAULT_CONFIG, ...(config ?? {}) }
}

export async function setConfig(patch: Partial<Config>): Promise<Config> {
  const current = await getConfig()
  const next = { ...current, ...patch }
  await chrome.storage.local.set({ config: next })
  return next
}

export async function getState(): Promise<State> {
  const { state } = await chrome.storage.local.get('state')
  return {
    ...DEFAULT_STATE,
    ...(state ?? {}),
    dailySignRecord: state?.dailySignRecord ?? {}
  }
}

export function setState(patch: Partial<State>): Promise<State> {
  const write = stateWriteQueue.then(async () => {
    const current = await getState()
    const next = { ...current, ...patch }
    await chrome.storage.local.set({ state: next })
    return next
  })

  stateWriteQueue = write.then(
    () => undefined,
    () => undefined
  )
  return write
}

export async function getLog(): Promise<LogEntry[]> {
  const { log } = await chrome.storage.local.get('log')
  return Array.isArray(log) ? log : []
}

export async function appendLog(entry: LogEntry): Promise<void> {
  const log = await getLog()
  log.push(entry)
  if (log.length > LOG_MAX) log.splice(0, log.length - LOG_MAX)
  await chrome.storage.local.set({ log })
}

export async function clearLog(): Promise<void> {
  await chrome.storage.local.set({ log: [] })
}
