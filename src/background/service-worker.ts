import { createAllAlarms, clearAllAlarms } from './alarms'
import { runClaim } from './tasks/claim'
import { runSign } from './tasks/sign'
import { runLogin } from './tasks/login'
import { markNotLoggedIn } from './login-state'
import { getState, getConfig, setState } from './storage'
import { DEFAULT_CONFIG, DEFAULT_STATE } from '../shared/defaults'
import { logger } from './logger'
import { isLoginPage } from './login-detect'
import { runSearch, type SearchConfig } from './search'
import type { CheckReport } from '../shared/types'
import { clearLoginBlock } from './login-block'

export {}

chrome.runtime.onInstalled.addListener(async () => {
  await initialize()
  const config = await getConfig()
  const state = await getState()
  if (config.enabled && !state.loginBlockedReason) {
    await runImmediateCheck('startup')
  }
})

chrome.runtime.onStartup.addListener(async () => {
  await initialize()
  const config = await getConfig()
  const state = await getState()
  if (config.enabled && !state.loginBlockedReason) {
    await runImmediateCheck('startup')
  }
})

chrome.action.onClicked.addListener(() => {
  void chrome.tabs.create({ url: chrome.runtime.getURL('src/options/options.html') })
})

chrome.alarms.onAlarm.addListener(alarm => {
  void (async () => {
    try {
      const state = await getState()
      if (state.loginBlockedReason) return

      console.info(`[AshHelper] alarm 触发: ${alarm.name}`)
      switch (alarm.name) {
        case 'claim':
          await runClaim()
          break
        case 'sign':
          await runSign()
          break
        case 'login-check':
          await checkLogin()
          break
      }
    } catch (e) {
      logger.error(`alarm ${alarm.name} 处理失败`, { error: String(e) })
    }
  })()
  return true
})

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'config-changed') {
    void (async () => {
      try {
        const prevEnabled = (await getConfig()).enabled
        const snapshot = (await chrome.storage.local.get('config')).config as
          | { enabled?: boolean }
          | undefined
        const nextEnabled = snapshot?.enabled
        await reconcileAlarmsWithConfig()
        if (prevEnabled === false && nextEnabled === true) {
          await runImmediateCheck('alarm')
        }
        sendResponse({ ok: true })
      } catch (e) {
        console.error('[AshHelper] config-changed 处理失败', e)
        sendResponse({ ok: false })
      }
    })()
    return true
  }

  if (msg?.action === 'startSearch') {
    void (async () => {
      try {
        const appConfig = await getConfig()
        const searchConfig: SearchConfig = {
          ...(msg.config as Omit<SearchConfig, 'baseUrl'>),
          baseUrl: appConfig.baseUrl
        }
        const result = await runSearch(
          msg.keyword ?? '',
          searchConfig,
          msg.statusTabId
        )
        sendResponse(result)
      } catch (e) {
        logger.error('搜索失败', { error: String(e) })
        sendResponse({ error: String(e) })
      }
    })()
    return true
  }

  if (msg?.type === 'manual-check') {
    void (async () => {
      try {
        const report = await runImmediateCheck('manual')
        sendResponse({ ok: true, report })
      } catch (e) {
        logger.error('手动检查失败', { error: String(e) })
        sendResponse({ ok: false, error: String(e) })
      }
    })()
    return true
  }

  if (msg?.type === 'get-report') {
    void (async () => {
      const { lastCheckReport } = await chrome.storage.session.get('lastCheckReport')
      sendResponse({ ok: true, report: lastCheckReport ?? null })
    })()
    return true
  }

  return false
})

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return
  const configChange = changes.config
  if (!configChange) return
  const prev = (configChange.oldValue as { enabled?: boolean } | undefined)?.enabled
  const next = (configChange.newValue as { enabled?: boolean } | undefined)?.enabled
  if (prev === undefined) return
  void (async () => {
    try {
      await reconcileAlarmsWithConfig()
      if (prev === next) return
      if (!prev && next) {
        await runImmediateCheck('alarm')
      }
    } catch (e) {
      console.error('[AshHelper] 配置变更处理失败', e)
    }
  })()
})

async function reconcileAlarmsWithConfig(): Promise<void> {
  const state = await getState()
  if (state.loginBlockedReason) {
    await clearAllAlarms()
    return
  }
  if (state.notLoggedInSince) return
  await clearAllAlarms()
  await createAllAlarms()
  logger.info('配置已更新，已重建 alarms')
}

async function initialize(): Promise<void> {
  await seedDefaults()
  const state = await getState()
  if (state.loginBlockedReason) {
    await clearAllAlarms()
    logger.warn(`自动登录已停止，等待手动检查：${state.loginBlockedReason}`)
    return
  }
  if (state.notLoggedInSince) {
    await chrome.alarms.create('login-check', { periodInMinutes: 5 })
    logger.warn('启动时仍处于未登录态，继续自检')
    return
  }
  await createAllAlarms()
  logger.info('AshHelper 已启动')
}

async function seedDefaults(): Promise<void> {
  const { config, state } = await chrome.storage.local.get(['config', 'state'])
  if (!config) await chrome.storage.local.set({ config: DEFAULT_CONFIG })
  if (!state) await chrome.storage.local.set({ state: DEFAULT_STATE })
}

async function checkLogin(): Promise<void> {
  const state = await getState()
  if (state.loginBlockedReason) {
    await chrome.alarms.clear('login-check')
    return
  }
  if (!state.notLoggedInSince) return
  const config = await getConfig()
  const signPageUrl = `${config.baseUrl.replace(/\/+$/, '')}/plugin.php?id=dsu_paulsign:sign`
  let html = ''
  try {
    const resp = await fetch(signPageUrl, { credentials: 'include' })
    html = await resp.text()
  } catch {
    return
  }
  if (isLoginPage(html)) {
    const res = await runLogin()
    if (res !== 'success') return
  }
  await setState({ notLoggedInSince: undefined, loginCheckFailCount: undefined })
  await clearAllAlarms()
  await createAllAlarms()
  logger.info('登录态已恢复，重建 alarms')
}

async function runImmediateCheck(trigger: 'startup' | 'manual' | 'alarm' = 'manual'): Promise<CheckReport> {
  logger.info(`立即检查 (${trigger})：登录 → 签到 → 领奖`)

  const state = await getState()
  const wasBlocked = Boolean(state.loginBlockedReason)
  if (wasBlocked && trigger !== 'manual') {
    const report: CheckReport = {
      ts: Date.now(),
      login: 'failed',
      sign: 'disabled',
      claim: 'disabled',
      trigger
    }
    await publishReport(report)
    return report
  }
  if (wasBlocked) await clearLoginBlock()

  if (state.notLoggedInSince) {
    await setState({ notLoggedInSince: undefined, loginCheckFailCount: undefined })
  }

  const config = await getConfig()
  const signPageUrl = `${config.baseUrl.replace(/\/+$/, '')}/plugin.php?id=dsu_paulsign:sign`
  let html = ''
  try {
    const resp = await fetch(signPageUrl, { credentials: 'include' })
    html = await resp.text()
  } catch (e) {
    logger.warn('立即检查：登录检测网络错误', { error: String(e) })
    await markNotLoggedIn()
    const report: CheckReport = {
      ts: Date.now(),
      login: 'failed',
      sign: 'failed',
      claim: 'failed',
      trigger
    }
    await publishReport(report)
    return report
  }

  if (isLoginPage(html)) {
    logger.warn('立即检查：未登录，尝试自动登录')
    const loginRes = await runLogin()
    if (loginRes !== 'success') {
      logger.error('立即检查：自动登录失败')
      if (loginRes !== 'blocked') await markNotLoggedIn()
      const report: CheckReport = {
        ts: Date.now(),
        login: 'failed',
        sign: loginRes === 'blocked' ? 'disabled' : 'failed',
        claim: loginRes === 'blocked' ? 'disabled' : 'failed',
        trigger
      }
      await publishReport(report)
      return report
    }
    logger.info('立即检查：自动登录成功')
    if (wasBlocked) {
      await clearAllAlarms()
      await createAllAlarms()
    }
    return runTasksAfterLogin(trigger)
  }

  logger.info('立即检查：✓ 登录态有效')

  if (wasBlocked) {
    await clearAllAlarms()
    await createAllAlarms()
  }

  return runTasksAfterLogin(trigger)
}

async function runTasksAfterLogin(
  trigger: CheckReport['trigger']
): Promise<CheckReport> {
  const signResult: CheckReport['sign'] = await runSign()
  const claimResult: CheckReport['claim'] = signResult === 'disabled'
    ? 'disabled'
    : await runClaim()
  const report: CheckReport = {
    ts: Date.now(),
    login: 'success',
    sign: signResult,
    claim: claimResult,
    trigger
  }
  await publishReport(report)
  logger.info(`立即检查完成 (${trigger})`, { ...report })
  return report
}

async function publishReport(report: CheckReport): Promise<void> {
  await chrome.storage.session.set({ lastCheckReport: report })
  try {
    await chrome.runtime.sendMessage({ type: 'check-report', report })
  } catch {
    void 0
  }
}