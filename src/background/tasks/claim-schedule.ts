import { getState, setState } from '../storage'
import { logger } from '../logger'

const MIN_DELAY_MS = 60_000

export async function rescheduleClaim(targetTs?: number): Promise<void> {
  const state = await getState()
  if (state.loginBlockedReason) {
    await chrome.alarms.clear('claim')
    return
  }

  const now = Date.now()
  const target = targetTs ?? state.nextClaimEarliestAt ?? now
  const delayMs = Math.max(MIN_DELAY_MS, target - now)

  await setState({ nextClaimEarliestAt: target })
  await chrome.alarms.clear('claim')
  await chrome.alarms.create('claim', { delayInMinutes: delayMs / 60_000 })
  if ((await getState()).loginBlockedReason) {
    await chrome.alarms.clear('claim')
    return
  }

  logger.info('claim alarm 已重排', {
    delayMinutes: Math.ceil(delayMs / 60_000),
    target: new Date(target).toISOString()
  })
}

export async function initializeClaimSchedule(): Promise<void> {
  const state = await getState()
  const now = Date.now()
  const earliest = state.nextClaimEarliestAt ?? 0

  if (state.lastClaimAt && now < earliest) {
    await rescheduleClaim(earliest)
    return
  }

  await rescheduleClaim(now)
}

export async function clearClaimSchedule(): Promise<void> {
  await setState({ nextClaimEarliestAt: undefined })
  await chrome.alarms.clear('claim')
}