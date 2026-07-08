import { getConfig, getState, setState } from '../storage'
import { logger } from '../logger'
import { getFormhash } from '../formhash'
import { LoginLostError, ParseError, FetchError } from '../errors'
import { isLoginPage } from '../login-detect'
import { withRetry } from '../retry'
import { rescheduleSign } from './sign-schedule'
import { runLogin } from './login'
import type { SignStatus } from '../../shared/types'

const SUCCESS_MARKS = [
  '恭喜你签到成功',
  '签到成功',
  '已经签到',
  '今日已签',
  '签到完成了'
]
const FAILURE_MARKS = ['签到失败', '不能重复签到', '未登录', '请先登录']
const RECORD_TTL_DAYS = 30

export type SignResult = 'success' | 'already' | 'failed' | 'disabled'

export async function runSign(): Promise<SignResult> {
  const today = todayInZone((await getConfig()).timezone)
  const state = await getState()
  if (state.dailySignRecord[today] === 'success') {
    logger.debug(`sign：${today} 已签到，跳过`)
    return 'already'
  }

  const outcome = await trySign()

  if (outcome === 'success') {
    const nextRecord = pruneRecord(state.dailySignRecord, today)
    nextRecord[today] = 'success'
    await setState({ dailySignRecord: nextRecord })
    const tomorrow = nextDayInZone((await getConfig()).timezone)
    await rescheduleSign(tomorrow.getTime())
    return 'success'
  }

  if (outcome === 'failed') {
    const retryAt = Date.now() + 30 * 60 * 1000
    await rescheduleSign(retryAt)
    logger.info('sign：未成功，30 分钟后重试')
    return 'failed'
  }

  return outcome
}

async function trySign(): Promise<SignResult> {
  const config = await getConfig()
  const signUrl = `${config.baseUrl.replace(/\/+$/, '')}/plugin.php?id=dsu_paulsign:sign&operation=qiandao&infloat=1&inajax=1`
  const result = await withRetry<SignResult>(async () => {
    const formhash = await getFormhash()
    if (!formhash) {
      await tryAutoLogin()
      throw LoginLostError()
    }

    const body = new URLSearchParams({ formhash, qdxq: 'yl' })

    let html = ''
    try {
      const resp = await fetch(signUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body,
        credentials: 'include'
      })
      html = await resp.text()
    } catch (e) {
      throw FetchError(e)
    }

    if (isLoginPage(html)) {
      await tryAutoLogin()
      throw LoginLostError()
    }

    if (SUCCESS_MARKS.some(m => html.includes(m))) {
      logger.info(`sign：✓ 签到成功`)
      return 'success' as SignResult
    }

    if (FAILURE_MARKS.some(m => html.includes(m))) {
      logger.warn('sign：✗ 站点返回失败标识')
      return 'failed' as SignResult
    }

    logger.warn(`sign：未识别响应 (htmlLen=${html.length})`, {
      head: html.slice(0, 200),
      tail: html.slice(-200)
    })
    throw ParseError('签到响应未识别')
  }, 3, 60_000)
  return result ?? 'failed'
}

async function tryAutoLogin(): Promise<void> {
  logger.info('sign：检测到登录态失效，尝试自动登录')
  await runLogin()
}

function pruneRecord(
  record: Record<string, SignStatus>,
  today: string
): Record<string, SignStatus> {
  const todayMs = Date.parse(today + 'T00:00:00Z')
  const ttlMs = RECORD_TTL_DAYS * 24 * 3600 * 1000
  const next: Record<string, SignStatus> = {}
  for (const [k, v] of Object.entries(record)) {
    const t = Date.parse(k + 'T00:00:00Z')
    if (!Number.isNaN(t) && todayMs - t < ttlMs) next[k] = v
  }
  return next
}

function todayInZone(timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date())
}

function nextDayInZone(timeZone: string): Date {
  const today = todayInZone(timeZone)
  const todayMs = Date.parse(today + 'T00:00:00Z')
  return new Date(todayMs + 24 * 3_600_000)
}