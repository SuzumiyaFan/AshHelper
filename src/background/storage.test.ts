import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getState, setState } from './storage'
import type { State } from '../shared/types'

let storedState: State

vi.stubGlobal('chrome', {
  storage: {
    local: {
      get: vi.fn(async () => ({ state: { ...storedState } })),
      set: vi.fn(async ({ state }: { state: State }) => {
        storedState = state
      })
    }
  }
})

describe('setState', () => {
  beforeEach(() => {
    storedState = {
      dailySignRecord: {},
      installId: 'test'
    }
  })

  it('并发状态写入不会覆盖登录阻止原因', async () => {
    await Promise.all([
      setState({ loginBlockedReason: '密码错误次数过多' }),
      setState({ nextSignAt: 123 })
    ])

    expect((await getState()).loginBlockedReason).toBe('密码错误次数过多')
  })
})
