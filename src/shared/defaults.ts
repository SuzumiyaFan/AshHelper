import type { Config, State } from './types'

export const DEFAULT_CONFIG: Config = {
  enabled: true,
  baseUrl: 'https://www.aish123.vip',
  timezone: 'Asia/Shanghai',
  loginUsername: '',
  loginPassword: ''
}

export const DEFAULT_STATE: State = {
  dailySignRecord: {},
  installId: crypto.randomUUID()
}
