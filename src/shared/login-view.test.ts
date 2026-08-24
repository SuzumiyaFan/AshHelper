import { describe, expect, it } from 'vitest'
import { resolveLoginView } from './login-view'
import type { CheckReport, State } from './types'

const state: State = {
  dailySignRecord: {},
  installId: 'test'
}

const failedReport: CheckReport = {
  ts: 100,
  login: 'failed',
  sign: 'failed',
  claim: 'failed',
  trigger: 'manual'
}

describe('resolveLoginView', () => {
  it('阻止原因优先于检查报告', () => {
    const result = resolveLoginView({
      state: { ...state, loginBlockedReason: '密码错误次数过多' },
      report: failedReport
    })

    expect(result).toEqual({
      status: 'failed',
      meta: '自动登录已停止：密码错误次数过多'
    })
  })

  it('较新的登录成功覆盖旧失败报告', () => {
    const result = resolveLoginView({
      state: { ...state, lastLoginAt: 200 },
      report: failedReport
    })

    expect(result.status).toBe('success')
    expect(result.meta).toContain('最近登录：')
  })

  it('登录时间较旧时保持检查报告', () => {
    expect(resolveLoginView({
      state: { ...state, lastLoginAt: 50 },
      report: failedReport
    })).toEqual({
      status: 'failed',
      meta: ''
    })
  })
})
