import { beforeEach, describe, expect, it, vi } from 'vitest'
import { rescheduleClaim } from './claim-schedule'
import { rescheduleSign } from './sign-schedule'
import { getState } from '../storage'

vi.mock('../storage', () => ({
  getState: vi.fn(),
  setState: vi.fn()
}))

vi.mock('../logger', () => ({
  logger: {
    info: vi.fn()
  }
}))

const alarmClear = vi.fn()
const alarmCreate = vi.fn()

vi.stubGlobal('chrome', {
  alarms: {
    clear: alarmClear,
    create: alarmCreate
  }
})

describe('blocked schedule race', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('领奖重排期间进入阻止状态时移除新 alarm', async () => {
    vi.mocked(getState)
      .mockResolvedValueOnce({ nextClaimEarliestAt: Date.now() } as never)
      .mockResolvedValueOnce({ loginBlockedReason: 'blocked' } as never)

    await rescheduleClaim(Date.now() + 60_000)

    expect(alarmCreate).toHaveBeenCalledWith('claim', expect.any(Object))
    expect(alarmClear).toHaveBeenLastCalledWith('claim')
    expect(alarmClear).toHaveBeenCalledTimes(2)
  })

  it('签到重排期间进入阻止状态时移除新 alarm', async () => {
    vi.mocked(getState)
      .mockResolvedValueOnce({} as never)
      .mockResolvedValueOnce({ loginBlockedReason: 'blocked' } as never)

    await rescheduleSign(Date.now() + 60_000)

    expect(alarmCreate).toHaveBeenCalledWith('sign', expect.any(Object))
    expect(alarmClear).toHaveBeenLastCalledWith('sign')
    expect(alarmClear).toHaveBeenCalledTimes(2)
  })
})
