import { AppError } from './errors'
import { logger } from './logger'

export async function withRetry<T>(
  fn: () => Promise<T>,
  attempts = 3,
  delayMs = 60_000
): Promise<T | null> {
  let lastErr: unknown
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn()
    } catch (e) {
      lastErr = e
      if (e instanceof AppError && !e.retryable) {
        logger.warn(`非可重试错误，立即返回: ${e.message}`)
        return null
      }
      if (i < attempts) {
        logger.warn(`第 ${i}/${attempts} 次失败，${delayMs / 1000}s 后重试: ${String(e)}`)
        await new Promise(r => setTimeout(r, delayMs))
      }
    }
  }
  logger.error('重试耗尽，放弃', { error: String(lastErr) })
  return null
}
