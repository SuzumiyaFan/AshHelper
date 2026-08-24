import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LoginLostError } from './errors'
import { clearFormhashCache } from './formhash'
import { withLoginRecovery } from './login-recovery'
import { runLogin } from './tasks/login'
import { getState } from './storage'

vi.mock('./formhash', () => ({
  clearFormhashCache: vi.fn()
}))

vi.mock('./logger', () => ({
  logger: {
    info: vi.fn()
  }
}))

vi.mock('./tasks/login', () => ({
  runLogin: vi.fn()
}))

vi.mock('./storage', () => ({
  getState: vi.fn()
}))

const clearCacheMock = vi.mocked(clearFormhashCache)
const runLoginMock = vi.mocked(runLogin)
const getStateMock = vi.mocked(getState)

describe('withLoginRecovery', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getStateMock.mockResolvedValue({} as never)
  })

  it('首次执行成功时不登录也不重试', async () => {
    const execute = vi.fn().mockResolvedValue('success')

    await expect(withLoginRecovery(execute)).resolves.toBe('success')
    expect(execute).toHaveBeenCalledOnce()
    expect(runLoginMock).not.toHaveBeenCalled()
    expect(clearCacheMock).not.toHaveBeenCalled()
  })

  it('登录成功后清缓存并立即重试一次', async () => {
    const execute = vi.fn()
      .mockRejectedValueOnce(LoginLostError())
      .mockResolvedValueOnce('success')
    runLoginMock.mockResolvedValue('success')

    await expect(withLoginRecovery(execute)).resolves.toBe('success')
    expect(runLoginMock).toHaveBeenCalledOnce()
    expect(clearCacheMock).toHaveBeenCalledOnce()
    expect(execute).toHaveBeenCalledTimes(2)
  })

  it('第二次仍失效时不进行第三次', async () => {
    const execute = vi.fn().mockRejectedValue(LoginLostError())
    runLoginMock.mockResolvedValue('success')

    await expect(withLoginRecovery(execute)).rejects.toMatchObject({ code: 'LOGIN_LOST' })
    expect(execute).toHaveBeenCalledTimes(2)
    expect(runLoginMock).toHaveBeenCalledOnce()
  })

  it('自动登录失败时不重试任务', async () => {
    const execute = vi.fn().mockRejectedValue(LoginLostError())
    runLoginMock.mockResolvedValue('failed')

    await expect(withLoginRecovery(execute)).rejects.toMatchObject({ code: 'LOGIN_LOST' })
    expect(execute).toHaveBeenCalledOnce()
    expect(clearCacheMock).not.toHaveBeenCalled()
  })

  it('非登录错误保持原样抛出', async () => {
    const error = new Error('network')
    const execute = vi.fn().mockRejectedValue(error)

    await expect(withLoginRecovery(execute)).rejects.toBe(error)
    expect(runLoginMock).not.toHaveBeenCalled()
  })

  it('阻止状态下不执行任务或自动登录', async () => {
    getStateMock.mockResolvedValue({ loginBlockedReason: '密码错误次数过多' } as never)
    const execute = vi.fn()

    await expect(withLoginRecovery(execute)).rejects.toMatchObject({ code: 'LOGIN_BLOCKED' })
    expect(execute).not.toHaveBeenCalled()
    expect(runLoginMock).not.toHaveBeenCalled()
  })

  it('登录后出现并发阻止时不重试任务', async () => {
    getStateMock
      .mockResolvedValueOnce({} as never)
      .mockResolvedValueOnce({} as never)
      .mockResolvedValueOnce({ loginBlockedReason: '密码错误次数过多' } as never)
    const execute = vi.fn().mockRejectedValue(LoginLostError())
    runLoginMock.mockResolvedValue('success')

    await expect(withLoginRecovery(execute)).rejects.toMatchObject({ code: 'LOGIN_BLOCKED' })
    expect(execute).toHaveBeenCalledOnce()
  })
})
