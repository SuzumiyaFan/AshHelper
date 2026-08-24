import { logger } from './logger'
import { setState } from './storage'

export async function blockAutoLogin(reason: string): Promise<void> {
  await setState({ loginBlockedReason: reason })
  await chrome.alarms.clear('login-check')
  await chrome.alarms.clear('sign')
  await chrome.alarms.clear('claim')
  logger.error(`自动登录已停止：${reason}`)

  try {
    await chrome.notifications.create('login-blocked', {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('public/icons/icon128.png'),
      title: 'AshHelper 自动登录已停止',
      message: `${reason}。请修正凭据后手动执行立即检查。`
    })
  } catch (error) {
    logger.error('自动登录停止通知创建失败', { error: String(error) })
  }
}

export async function clearLoginBlock(): Promise<void> {
  await setState({ loginBlockedReason: undefined })
}
