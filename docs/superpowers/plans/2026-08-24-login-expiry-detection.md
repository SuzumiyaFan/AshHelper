# Login Expiry Detection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 识别 Discuz 接口返回的未登录响应，自动登录成功后清除旧 `formhash` 并立即重试当前签到或领奖任务。

**Architecture:** `login-detect.ts` 统一识别明确未登录文案与登录表单；`login-recovery.ts` 捕获 `LOGIN_LOST`，最多执行一次登录恢复和一次立即重试；`runLogin()` 成功后清除会话缓存。签到、领奖只负责抛出 `LoginLostError`，不再各自实现登录恢复。

**Tech Stack:** TypeScript、Vitest、Chrome Extension MV3、Vite。

---

## 文件结构

- Modify: `package.json` — 增加 Vitest 测试命令。
- Modify: `src/background/login-detect.ts` — 强/弱登录失效信号。
- Create: `src/background/login-detect.test.ts` — 登录失效识别回归测试。
- Create: `src/background/login-recovery.ts` — 单次登录恢复及立即重试。
- Create: `src/background/login-recovery.test.ts` — 重试次数与缓存清理测试。
- Modify: `src/background/tasks/login.ts` — 登录成功清除旧 `formhash`。
- Modify: `src/background/tasks/sign.ts` — 使用统一恢复包装器。
- Modify: `src/background/tasks/claim.ts` — 使用统一恢复包装器。
- Modify: `docs/superpowers/plans/2026-07-08-ashhelper-regenerate.md` — 同步再生计划。

## Task 1：建立测试入口

- [ ] 安装测试依赖：

```powershell
npm install --save-dev vitest
```

- [ ] 在 `package.json` 增加：

```json
"test": "vitest run"
```

- [ ] 运行 `npm test`，预期成功启动 Vitest，但提示尚无测试。

## Task 2：修复未登录响应识别

- [ ] 创建 `src/background/login-detect.test.ts`：

```typescript
import { describe, expect, it } from 'vitest'
import { isLoginPage } from './login-detect'

describe('isLoginPage', () => {
  it.each([
    '请先登录',
    '您需要先登录才能继续本操作',
    '抱歉，您尚未登录',
    '登录后才能继续操作'
  ])('识别明确未登录文案：%s', message => {
    expect(isLoginPage(`<root>${message}</root>`)).toBe(true)
  })

  it('识别无 formhash 的登录表单', () => {
    expect(isLoginPage('<form name="login"><input name="loginfield"></form>')).toBe(true)
  })

  it('不误判正常含 formhash 的签到页面', () => {
    expect(isLoginPage('<form><input name="formhash" value="1234abcd"></form>')).toBe(false)
  })

  it('有效 formhash 优先于页面中的隐藏未登录提示', () => {
    expect(isLoginPage(
      '<input name="formhash" value="1234abcd"><script>请先登录</script>'
    )).toBe(false)
  })
})
```

- [ ] 运行 `npm test -- login-detect.test.ts`，预期明确未登录文案用例失败。

- [ ] 修改 `login-detect.ts`：

```typescript
const EXPLICIT_LOGIN_LOST_PATTERNS: RegExp[] = [
  /请先登录/,
  /需要先登录/,
  /尚未登录/,
  /登录后才能/
]

const LOGIN_FORM_PATTERNS: RegExp[] = [
  /<form[^>]+name=["']login["']/i,
  /<input[^>]+name=["']loginfield["']/i,
  />登[ ]*录</,
  /action=["']\.?\/member\.php\?mod=logging&action=login["']/i
]

const FORM_HASH_REGEX = /name=["']formhash["']\s+value=["']([a-f0-9]{8})["']/i

export function isLoginPage(html: string): boolean {
  if (LOGIN_FORM_PATTERNS.some(pattern => pattern.test(html))) return true
  if (FORM_HASH_REGEX.test(html)) return false
  return EXPLICIT_LOGIN_LOST_PATTERNS.some(pattern => pattern.test(html))
}

export function isAuthenticatedPage(html: string): boolean {
  if (LOGIN_FORM_PATTERNS.some(pattern => pattern.test(html))) return false
  return extractFormhash(html) !== null
}
```

- [ ] 重跑测试，预期全部通过。

## Task 3：单次登录恢复与立即重试

- [ ] 创建 `src/background/login-recovery.test.ts`，使用 Vitest mock 验证：
  - 首次成功时不登录、不重试；
  - 首次抛 `LOGIN_LOST` 且登录成功时，清缓存并立即执行第二次；
  - 第二次仍失效时不进行第三次；
  - 登录失败时不重试任务。

核心测试：

```typescript
it('登录成功后清缓存并立即重试一次', async () => {
  execute
    .mockRejectedValueOnce(LoginLostError())
    .mockResolvedValueOnce('success')
  runLogin.mockResolvedValue('success')

  await expect(withLoginRecovery(execute)).resolves.toBe('success')
  expect(clearFormhashCache).toHaveBeenCalledOnce()
  expect(execute).toHaveBeenCalledTimes(2)
})
```

- [ ] 运行该测试，预期因 `login-recovery.ts` 不存在而失败。

- [ ] 创建 `src/background/login-recovery.ts`：

```typescript
import { AppError } from './errors'
import { clearFormhashCache } from './formhash'
import { logger } from './logger'
import { runLogin } from './tasks/login'

export async function withLoginRecovery<T>(execute: () => Promise<T>): Promise<T> {
  try {
    return await execute()
  } catch (error) {
    if (!(error instanceof AppError) || error.code !== 'LOGIN_LOST') throw error

    logger.info('检测到登录态失效，尝试自动登录')
    const loginResult = await runLogin()
    if (loginResult !== 'success') throw error

    await clearFormhashCache()
    logger.info('自动登录成功，立即重试当前任务')
    return execute()
  }
}
```

- [ ] 重跑测试，预期全部通过。

## Task 4：接入签到、领奖和登录任务

- [ ] `runLogin()` 使用签到页而不是论坛首页验证登录成功：

```typescript
const verifyUrl = `${base}/plugin.php?id=dsu_paulsign:sign`
const verified = await verifyLoggedIn(verifyUrl)
```

`verifyLoggedIn()` 必须调用 `isAuthenticatedPage(html)`；无登录表单但也无 `formhash` 时返回 `false` 并记录响应摘要。

- [ ] 登录成功分支在写入状态前调用：

```typescript
await clearFormhashCache()
```

- [ ] `sign.ts` 将 `withRetry` 内的请求逻辑包入：

```typescript
const result = await withRetry<SignResult>(
  () => withLoginRecovery(executeSignRequest),
  3,
  60_000
)
```

`executeSignRequest()` 遇到缺失 `formhash` 或 `isLoginPage(html)` 时仅抛出 `LoginLostError()`；删除任务内的 `tryAutoLogin()`。

- [ ] `claim.ts` 使用相同结构：

```typescript
const result = await withRetry<ClaimOutcome>(
  () => withLoginRecovery(executeClaimRequest),
  3,
  60_000
)
```

- [ ] 运行：

```powershell
npm test
npm run build
```

预期：所有测试通过；TypeScript 与 Vite 构建成功。

## Task 5：同步再生计划

- [ ] 更新 `docs/superpowers/plans/2026-07-08-ashhelper-regenerate.md`：
  - 添加 `login-recovery.ts` 与测试；
  - 登录表单优先；有效 `formhash` 优先于隐藏提示文本；
  - 登录成功必须由签到页有效 `formhash` 证明；
  - 登录成功清除 `formhash`；
  - 签到/领奖恢复后立即重试且最多一次。

- [ ] 搜索并确认再生计划中不存在任务内部 `tryAutoLogin()` 旧实现。

## Self-Review

- 设计要求均有对应任务。
- 登录恢复最多一次，不会形成无限循环。
- 未把所有未知响应误判为未登录。
- 缓存清理发生在登录成功后。
- 签到和领奖共享同一恢复实现，避免重复。
