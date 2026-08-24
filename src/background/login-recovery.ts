import { AppError, LoginBlockedError } from './errors'
import { clearFormhashCache } from './formhash'
import { logger } from './logger'
import { getState } from './storage'
import { runLogin } from './tasks/login'

export async function withLoginRecovery<T>(execute: () => Promise<T>): Promise<T> {
  await ensureAutoLoginAllowed()

  try {
    return await execute()
  } catch (error) {
    if (!(error instanceof AppError) || error.code !== 'LOGIN_LOST') throw error

    await ensureAutoLoginAllowed()
    logger.info('检测到登录态失效，尝试自动登录')
    const loginResult = await runLogin()
    if (loginResult === 'blocked') await ensureAutoLoginAllowed()
    if (loginResult !== 'success') throw error

    await clearFormhashCache()
    await ensureAutoLoginAllowed()
    logger.info('自动登录成功，立即重试当前任务')
    return execute()
  }
}

async function ensureAutoLoginAllowed(): Promise<void> {
  const reason = (await getState()).loginBlockedReason
  if (reason) throw LoginBlockedError(reason)
}
