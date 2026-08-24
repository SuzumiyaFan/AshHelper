# Login Block Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 凭据错误时停止所有自动登录与任务自检，只允许手动检查重试，并实时刷新 Options 登录状态。

**Architecture:** 登录响应解析保持为纯函数；持久阻止状态保存在 `State.loginBlockedReason`；Service Worker 的所有自动入口尊重该状态。Options 根据阻止状态、`lastLoginAt` 和最后检查报告的时间顺序计算登录卡片。

**Tech Stack:** TypeScript、Vitest、Chrome MV3。

---

## Task 1：解析凭据阻止响应

**Files:**
- Create: `src/background/login-response.ts`
- Create: `src/background/login-response.test.ts`

- [ ] 先写测试，使用网站实际 XML：

```typescript
expect(extractLoginBlockedReason(xml))
  .toBe('密码错误次数过多，请 15 分钟后重新登录')
```

- [ ] 验证测试失败。
- [ ] 实现 `extractLoginBlockedReason()`：去除 CDATA/script，仅匹配“密码错误次数过多”及明确密码错误。
- [ ] 验证测试通过。

## Task 2：持久化阻止状态并停止 alarms

**Files:**
- Modify: `src/shared/types.ts`
- Create: `src/background/login-block.ts`
- Modify: `src/background/tasks/login.ts`

- [ ] `State` 增加 `loginBlockedReason?: string`。
- [ ] `blockAutoLogin(reason)`：
  - 写入状态；
  - 清除 `login-check`、`sign`、`claim`；
  - 记录 error；
  - 发送“自动登录已停止”通知。
- [ ] 登录 POST 响应命中凭据错误时返回 `blocked`，不重试、不验证签到页。
- [ ] 登录成功时清除 `loginBlockedReason`。

## Task 3：阻止所有自动入口，仅允许手动检查

**Files:**
- Modify: `src/background/service-worker.ts`
- Modify: `src/background/login-recovery.ts`
- Modify: `src/background/tasks/sign.ts`
- Modify: `src/background/tasks/claim.ts`

- [ ] 启动、alarm、`login-check` 检测到阻止状态后不请求登录。
- [ ] `runImmediateCheck('manual')` 开始时清除阻止状态并允许一次请求。
- [ ] 登录返回 `blocked` 时不调用 `markNotLoggedIn()`，避免重新创建 `login-check`。
- [ ] 签到、领奖发现阻止状态时返回 `disabled`，不得重新安排失败 alarm。
- [ ] 签到返回 `disabled` 后跳过领奖；两个重排函数在创建 alarm 前后检查阻止状态，消除并发重建 alarm 的竞态。
- [ ] `setState()` 串行化读改写，避免并发任务覆盖 `loginBlockedReason`；登录恢复在首次执行、登录前和任务重试前重新检查阻止状态。

## Task 4：Options 状态即时刷新

**Files:**
- Create: `src/shared/login-view.ts`
- Create: `src/shared/login-view.test.ts`
- Modify: `src/options/options.ts`

- [ ] 纯函数按优先级解析状态：
  1. `loginBlockedReason` → failed；
  2. `lastLoginAt > report.ts` → success；
  3. 否则使用 report。
- [ ] Options 的 `refreshAll()` 应用该结果。
- [ ] `renderStatus()` 显示阻止原因及“等待手动执行立即检查”。
- [ ] 利用现有 `storage.onChanged` 自动刷新。

## Task 5：文档与验证

- [ ] 同步 `2026-07-08-ashhelper-regenerate.md`。
- [ ] 运行：

```powershell
npm test
npm run build
git diff --check
```

预期：全部测试通过、生产构建成功、无补丁格式错误。
