import { getState, setState } from './storage'
import { logger } from './logger'
import { isLoginPage } from './login-detect'
import { clearFormhashCache } from './formhash'
import { createAllAlarms } from './alarms'

const SIGN_PAGE_URL = 'https://www.aish123.vip/plugin.php?id=dsu_paulsign:sign'
const LOGIN_CHECK_FAIL_THRESHOLD = 12
const LOGIN_CHECK_NORMAL_PERIOD = 5
const LOGIN_CHECK_DEGRADED_PERIOD = 60

export async function markNotLoggedIn(): Promise<void> {
  const state = await getState()
  if (state.notLoggedInSince) return

  await setState({
    notLoggedInSince: Date.now(),
    loginCheckFailCount: 0
  })
  await clearFormhashCache()

  await chrome.alarms.clear('jump')
  await chrome.alarms.clear('claim')
  await chrome.alarms.clear('sign')

  await chrome.alarms.create('login-check', {
    periodInMinutes: LOGIN_CHECK_NORMAL_PERIOD
  })

  logger.warn('检测到登录态失效，已暂停所有任务')
  try {
    await chrome.notifications.create('login-lost', {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('public/icons/icon128.png'),
      title: 'AshHelper 已暂停',
      message: '登录态已失效，请在浏览器重新登录 aish123.vip'
    })
  } catch (e) {
    logger.warn('桌面通知创建失败', { error: String(e) })
  }
}

export async function checkLogin(): Promise<void> {
  const state = await getState()
  if (!state.notLoggedInSince) return

  let html = ''
  try {
    const resp = await fetch(SIGN_PAGE_URL, { credentials: 'include' })
    html = await resp.text()
  } catch (e) {
    logger.warn('login-check 网络错误', { error: String(e) })
    return
  }

  if (isLoginPage(html)) {
    const failCount = (state.loginCheckFailCount ?? 0) + 1
    await setState({ loginCheckFailCount: failCount })

    if (failCount >= LOGIN_CHECK_FAIL_THRESHOLD) {
      await chrome.alarms.clear('login-check')
      await chrome.alarms.create('login-check', {
        periodInMinutes: LOGIN_CHECK_DEGRADED_PERIOD
      })
      logger.warn(`连续 ${failCount} 次未登录，降频到 ${LOGIN_CHECK_DEGRADED_PERIOD} 分钟`)
    }
    return
  }

  await setState({ notLoggedInSince: undefined, loginCheckFailCount: undefined })
  await chrome.alarms.clear('login-check')
  await createAllAlarms()

  logger.info('已恢复登录态')
  try {
    await chrome.notifications.create('login-recovered', {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('public/icons/icon128.png'),
      title: 'AshHelper 已恢复',
      message: '登录态已恢复，任务继续运行'
    })
  } catch (e) {
    logger.warn('桌面通知创建失败', { error: String(e) })
  }
}
