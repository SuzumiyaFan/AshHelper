export interface Config {
  enabled: boolean
  baseUrl: string
  timezone: string
  loginUsername: string
  loginPassword: string
}

export type SignStatus = 'success' | 'failed'

export interface State {
  lastClaimAt?: number
  nextClaimEarliestAt?: number
  nextSignAt?: number
  lastLoginAt?: number
  dailySignRecord: Record<string, SignStatus>
  notLoggedInSince?: number
  loginCheckFailCount?: number
  loginBlockedReason?: string
  installId: string
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

export interface CheckReport {
  ts: number
  login: 'success' | 'failed' | 'skipped'
  sign: 'success' | 'already' | 'failed' | 'notReady' | 'disabled'
  claim: 'success' | 'notReady' | 'failed' | 'disabled'
  trigger: 'startup' | 'manual' | 'alarm'
}

export interface LogEntry {
  ts: number
  level: LogLevel
  msg: string
  context?: Record<string, unknown>
}
