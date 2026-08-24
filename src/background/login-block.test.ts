import { beforeEach, describe, expect, it, vi } from 'vitest'
import { blockAutoLogin, clearLoginBlock } from './login-block'
import { setState } from './storage'

vi.mock('./storage', () => ({
  setState: vi.fn()
}))

vi.mock('./logger', () => ({
  logger: {
    error: vi.fn()
  }
}))

const alarmClear = vi.fn()
const notificationCreate = vi.fn()

vi.stubGlobal('chrome', {
  alarms: {
    clear: alarmClear
  },
  notifications: {
    create: notificationCreate
  },
  runtime: {
    getURL: vi.fn(() => 'icon.png')
  }
})

describe('login block', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('保存错误并停止所有自动任务', async () => {
    await blockAutoLogin('密码错误次数过多，请 15 分钟后重新登录')

    expect(setState).toHaveBeenCalledWith({
      loginBlockedReason: '密码错误次数过多，请 15 分钟后重新登录'
    })
    expect(alarmClear.mock.calls.map(([name]) => name))
      .toEqual(['login-check', 'sign', 'claim'])
    expect(notificationCreate).toHaveBeenCalledOnce()
  })

  it('手动检查可以清除阻止状态', async () => {
    await clearLoginBlock()

    expect(setState).toHaveBeenCalledWith({ loginBlockedReason: undefined })
  })
})
