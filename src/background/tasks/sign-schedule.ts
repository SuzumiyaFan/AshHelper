import { getState, setState } from '../storage'
import { logger } from '../logger'

const MIN_DELAY_MS = 60_000
const SIGN_TARGET_HOUR = 0
const SIGN_TARGET_MINUTE = 5

export async function rescheduleSign(targetTs: number): Promise<void> {
  if ((await getState()).loginBlockedReason) {
    await chrome.alarms.clear('sign')
    return
  }

  const now = Date.now()
  const delayMs = Math.max(MIN_DELAY_MS, targetTs - now)

  await chrome.alarms.clear('sign')
  await chrome.alarms.create('sign', { delayInMinutes: delayMs / 60_000 })
  await setState({ nextSignAt: targetTs })
  if ((await getState()).loginBlockedReason) {
    await chrome.alarms.clear('sign')
    return
  }

  logger.info('sign alarm 已重排', {
    delayMinutes: Math.ceil(delayMs / 60_000),
    target: new Date(targetTs).toISOString()
  })
}

export async function clearSignSchedule(): Promise<void> {
  await chrome.alarms.clear('sign')
}

/**
 * Compute the next 00:05 wall-clock instant in `timeZone` that is strictly after `nowMs`.
 * Used after a successful sign-in (where today is already done) so the next alarm lands on
 * the following day at the configured sign-in window in the user's timezone.
 */
export function nextSignTarget(timeZone: string, nowMs: number = Date.now()): number {
  const today = todayInZone(nowMs, timeZone)
  const todayDone = (current: string) => current === today
  // 优先：今天的 00:05（如果尚未过）→ 否则明天的 00:05
  const todayAt = todayTarget(timeZone, nowMs)
  if (todayAt > nowMs && !todayDone(todayInZone(todayAt, timeZone))) {
    return todayAt
  }
  return nextDayTarget(timeZone, nowMs)
}

export async function initializeSignSchedule(timeZone: string): Promise<void> {
  const state = await getState()
  const now = Date.now()
  const today = todayInZone(now, timeZone)

  if (state.dailySignRecord[today] === 'success') {
    const tomorrow = nextDayTarget(timeZone, now)
    await rescheduleSign(tomorrow)
    return
  }

  const target = todayTarget(timeZone, now)
  if (target <= now) {
    await rescheduleSign(now + 60_000)
    return
  }
  await rescheduleSign(target)
}

function todayTarget(timeZone: string, nowMs: number): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  }).formatToParts(new Date(nowMs))
  const get = (t: string) => Number(parts.find(p => p.type === t)?.value ?? '0')
  const y = get('year')
  const m = get('month')
  const d = get('day')
  const utcGuess = Date.UTC(y, m - 1, d, SIGN_TARGET_HOUR, SIGN_TARGET_MINUTE, 0)
  const offsetMin = getTimezoneOffsetMinutes(timeZone, new Date(utcGuess))
  return utcGuess - offsetMin * 60_000
}

function nextDayTarget(timeZone: string, nowMs: number): number {
  return todayTarget(timeZone, nowMs) + 24 * 3_600_000
}

function todayInZone(nowMs: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date(nowMs))
}

function getTimezoneOffsetMinutes(tz: string, ref: Date): number {
  const tzn = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    timeZoneName: 'shortOffset'
  })
    .formatToParts(ref)
    .find(p => p.type === 'timeZoneName')?.value ?? 'GMT+0'
  const m = tzn.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/i)
  if (!m) return 0
  const sign = m[1] === '-' ? -1 : 1
  const h = Number(m[2] ?? 0)
  const mi = Number(m[3] ?? 0)
  return sign * (h * 60 + mi)
}