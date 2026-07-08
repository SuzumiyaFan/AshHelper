import type { LogEntry, LogLevel } from '../shared/types'
import { appendLog } from './storage'

async function write(
  level: LogLevel,
  msg: string,
  context?: Record<string, unknown>
): Promise<void> {
  const entry: LogEntry = { ts: Date.now(), level, msg, context }
  const tag = '[AshHelper]'
  if (level === 'error') console.error(tag, msg, context ?? '')
  else if (level === 'warn') console.warn(tag, msg, context ?? '')
  else if (level === 'info') console.info(tag, msg, context ?? '')
  else console.log(tag, msg, context ?? '')
  await appendLog(entry)
}

export const logger = {
  debug: (msg: string, ctx?: Record<string, unknown>) => write('debug', msg, ctx),
  info: (msg: string, ctx?: Record<string, unknown>) => write('info', msg, ctx),
  warn: (msg: string, ctx?: Record<string, unknown>) => write('warn', msg, ctx),
  error: (msg: string, ctx?: Record<string, unknown>) => write('error', msg, ctx)
}
