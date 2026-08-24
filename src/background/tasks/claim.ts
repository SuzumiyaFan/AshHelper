import { getConfig, getState, setState } from '../storage'
import { logger } from '../logger'
import { getFormhash } from '../formhash'
import { LoginLostError, ParseError, FetchError } from '../errors'
import { isLoginPage } from '../login-detect'
import { withLoginRecovery } from '../login-recovery'
import { withRetry } from '../retry'
import { rescheduleClaim } from './claim-schedule'

const SUCCESS_MARK = '操作完成'
const NOT_ENOUGH_MARKS = ['未达到最低领取收益标准', '未达到最低收益', '收益不足', '未达标']
const REMAINING_REGEX = /(\d+)\s*小时|剩余.*?(\d+)\s*分/
const CLAIM_INTERVAL_HOURS = 5

export type ClaimResult = 'success' | 'notReady' | 'failed' | 'disabled'

type ClaimOutcome = 'success' | 'notReady' | 'error' | 'blocked'

export async function runClaim(): Promise<ClaimResult> {
  const state = await getState()
  if (state.loginBlockedReason) return 'disabled'

  const now = Date.now()
  const earliest = state.nextClaimEarliestAt ?? 0

  if (state.lastClaimAt && now < earliest) {
    logger.warn('claim：尚未过冷却时间，跳过（不应发生）', {
      waitMinutes: Math.ceil((earliest - now) / 60_000),
      nextEarliestAt: new Date(earliest).toISOString()
    })
    return 'notReady'
  }

  const outcome = await tryClaim()

  if (outcome === 'success') {
    const intervalMs = CLAIM_INTERVAL_HOURS * 3_600_000
    const nextEarliestAt = now + intervalMs
    await setState({ lastClaimAt: now, nextClaimEarliestAt: nextEarliestAt })
    await rescheduleClaim(nextEarliestAt)
    return 'success'
  }

  if (outcome === 'notReady') {
    const pollAt = now + 5 * 60 * 1000
    await rescheduleClaim(pollAt)
    logger.info('claim：未达标，5 分钟后重试')
    return 'notReady'
  }

  if (outcome === 'blocked') return 'disabled'

  const retryAt = now + 5 * 60 * 1000
  await rescheduleClaim(retryAt)
  logger.warn('claim：本次领取失败，5 分钟后重试')
  return 'failed'
}

async function tryClaim(): Promise<ClaimOutcome> {
  const config = await getConfig()
  const claimUrl = `${config.baseUrl.replace(/\/+$/, '')}/plugin.php?id=miner:misc&action=getoutput`
  const result = await withRetry<ClaimOutcome>(
    () => withLoginRecovery(() => executeClaimRequest(claimUrl)),
    3,
    60_000
  )
  if (result) return result
  return (await getState()).loginBlockedReason ? 'blocked' : 'error'
}

async function executeClaimRequest(claimUrl: string): Promise<ClaimOutcome> {
  const formhash = await getFormhash()
  if (!formhash) throw LoginLostError()

  const formData = new FormData()
  formData.append('formhash', formhash)
  formData.append('getoutputsubmit', 'true')

  let html = ''
  try {
    const response = await fetch(claimUrl, {
      method: 'POST',
      body: formData,
      credentials: 'include'
    })
    html = await response.text()
  } catch (error) {
    throw FetchError(error)
  }

  if (isLoginPage(html)) throw LoginLostError()

  if (html.includes(SUCCESS_MARK)) {
    logger.info('claim：✓ 领取成功')
    return 'success'
  }

  const remaining = html.match(REMAINING_REGEX)
  if (remaining) {
    logger.info(`claim：✗ 未达标，剩余: ${remaining[0]}`)
    return 'notReady'
  }

  if (NOT_ENOUGH_MARKS.some(mark => html.includes(mark))) {
    logger.info('claim：✗ 未达到最低领取收益标准，再等下一轮')
    return 'notReady'
  }

  if (/\d+\s*(?:分|秒|分钟|秒钟|小时)/.test(html)) {
    logger.info('claim：✗ 未达标，检测到时间提示但格式未精确匹配')
    return 'notReady'
  }

  logger.warn(`claim：未识别响应 (htmlLen=${html.length})`, {
    head: html.slice(0, 200),
    tail: html.slice(-200)
  })
  throw ParseError('未识别响应内容')
}