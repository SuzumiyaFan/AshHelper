export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public retryable: boolean
  ) {
    super(message)
    this.name = 'AppError'
  }
}

export const FetchError = (e: unknown): AppError =>
  new AppError('FETCH', `网络错误: ${String(e)}`, true)

export const LoginLostError = (): AppError =>
  new AppError('LOGIN_LOST', '登录态已失效', false)

export const LoginBlockedError = (reason: string): AppError =>
  new AppError('LOGIN_BLOCKED', `自动登录已停止: ${reason}`, false)

export const FormhashMissingError = (): AppError =>
  new AppError('NO_FORMHASH', '未找到 formhash', false)

export const ParseError = (msg: string): AppError =>
  new AppError('PARSE', `解析失败: ${msg}`, true)
