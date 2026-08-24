import type { CheckReport, State } from './types'

interface ResolveLoginViewInput {
  state: State
  report: CheckReport | null
}

interface LoginView {
  status: CheckReport['login']
  meta: string
}

export function resolveLoginView({
  state,
  report
}: ResolveLoginViewInput): LoginView {
  if (state.loginBlockedReason) {
    return {
      status: 'failed',
      meta: `自动登录已停止：${state.loginBlockedReason}`
    }
  }

  if (state.lastLoginAt && (!report || state.lastLoginAt > report.ts)) {
    return {
      status: 'success',
      meta: `最近登录：${new Date(state.lastLoginAt).toLocaleString()}`
    }
  }

  return {
    status: report?.login ?? 'skipped',
    meta: ''
  }
}
