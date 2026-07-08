import { getConfig } from './storage'
import { initializeClaimSchedule } from './tasks/claim-schedule'
import { initializeSignSchedule } from './tasks/sign-schedule'

export async function createAllAlarms(): Promise<void> {
  const config = await getConfig()
  const existing = await chrome.alarms.getAll()
  const has = (name: string) => existing.some(a => a.name === name)

  if (!config.enabled) {
    if (!has('login-check')) {
      await chrome.alarms.create('login-check', { periodInMinutes: 5 })
    }
    return
  }

  await initializeClaimSchedule()
  await initializeSignSchedule(config.timezone)
}

export async function clearAllAlarms(): Promise<void> {
  await chrome.alarms.clear('claim')
  await chrome.alarms.clear('sign')
  await chrome.alarms.clear('login-check')
}
