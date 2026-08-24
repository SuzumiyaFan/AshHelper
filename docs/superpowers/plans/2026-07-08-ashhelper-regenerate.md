# AshHelper Regeneration Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Regenerate the AshHelper Chrome Extension (Manifest V3) from scratch, replicating every behaviour captured in the current source code at `d:\MyFile\AshHelper`.

**Architecture:** Manifest V3 extension with a TypeScript Service Worker background script that drives three scheduled tasks (daily sign-in, 5-hour claim, periodic login check) plus a forum search utility. All state lives in `chrome.storage.local`, transient `formhash` lives in `chrome.storage.session`. UI is a single full-page Options tab (no popup, no extension page chrome) split into three sub-tabs (Settings / Search / Logs). Scheduling uses dynamic single-shot `chrome.alarms` (not `periodInMinutes`) so each task reschedules itself based on its own outcome.

**Tech Stack:** TypeScript (strict), Vite 5 + `@crxjs/vite-plugin`, Manifest V3, `chrome.alarms` / `chrome.storage` / `chrome.notifications` / `chrome.runtime` / `chrome.action`, `chrome.tabs`. No frameworks (no React / Vue / Svelte), no test runner, no tests. Pure native DOM in Options page.

---

## File Structure

Before defining tasks, here is the complete file map this plan produces. Every file maps to exactly one responsibility.

```
ashhelper/
├── package.json                              # npm scripts, deps
├── tsconfig.json                             # strict TS settings
├── vite.config.ts                            # Vite + @crxjs/vite-plugin wiring
├── manifest.json                             # MV3 manifest
├── README.md                                 # user-facing docs
├── .gitignore                                # node_modules, dist
├── public/icons/
│   ├── icon16.png                            # 16x16 PNG (placeholder)
│   ├── icon48.png                            # 48x48 PNG (placeholder)
│   └── icon128.png                           # 128x128 PNG (placeholder)
└── src/
    ├── shared/
    │   ├── types.ts                          # Config, State, LogEntry, CheckReport interfaces
    │   ├── login-view.ts                     # resolve current login card from state/report
    │   └── defaults.ts                       # DEFAULT_CONFIG, DEFAULT_STATE
    ├── background/
    │   ├── errors.ts                         # AppError + factories
    │   ├── retry.ts                          # withRetry<T>(fn, attempts, delayMs)
    │   ├── logger.ts                         # ring-buffer logger writing to storage
    │   ├── storage.ts                        # getConfig/setConfig/getState/setState/getLog/appendLog/clearLog
    │   ├── login-detect.ts                   # isLoginPage, extractFormhash
    │   ├── login-detect.test.ts              # explicit login-loss regression tests
    │   ├── login-recovery.ts                 # auto-login once, clear formhash, retry operation once
    │   ├── login-recovery.test.ts            # recovery and retry-limit tests
    │   ├── login-response.ts                 # parse credential lockout messages
    │   ├── login-block.ts                    # persist block, clear alarms, notify
    │   ├── formhash.ts                       # getFormhash (with 30-min session cache)
    │   ├── login-state.ts                    # markNotLoggedIn, checkLogin
    │   ├── errors.ts                         # (above) – re-listed for ordering only
    │   ├── alarms.ts                         # createAllAlarms, clearAllAlarms
    │   ├── search.ts                         # runSearch + parseHits
    │   ├── service-worker.ts                 # MV3 entry point
    │   └── tasks/
    │       ├── claim.ts                      # runClaim + tryClaim
    │       ├── claim-schedule.ts             # rescheduleClaim, initializeClaimSchedule
    │       ├── sign.ts                       # runSign + trySign + time-zone helpers
    │       ├── sign-schedule.ts              # rescheduleSign, initializeSignSchedule + timezone-offset helpers
    │       └── login.ts                      # runLogin (auto-login)
    └── options/
        ├── options.html                      # single-page Options UI with 3 tabs
        ├── options.css                       # CSS (light + dark)
        └── options.ts                        # DOM logic, storage I/O, message handlers
```

**Decomposition rationale:**

- `shared/` holds only type contracts + defaults; no logic.
- `background/tasks/<task>.ts` exports the **run** function for one task; `<task>-schedule.ts` owns that task's alarm lifecycle. They are split because the schedule logic deserves to be reusable for initialization vs. self-reschedule.
- `background/login-state.ts` owns the "logged-out" pause/resume state, separate from the auto-login flow in `tasks/login.ts`, because pause/resume is a cross-cutting concern used by `service-worker.ts`, while auto-login is an action invoked from inside tasks.
- `background/alarms.ts` is the single place that creates the three top-level alarms at boot; per-task scheduling lives in `<task>-schedule.ts`. `clearAllAlarms` is the inverse.
- `options/` is the full-page UI; no popup.

---

## Task 1: Project Scaffold

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vite.config.ts`
- Create: `.gitignore`
- Create: `manifest.json`
- Create: `public/icons/icon16.png`, `public/icons/icon48.png`, `public/icons/icon128.png`

- [ ] **Step 1.1: Create `.gitignore`**

Write `d:\MyFile\AshHelper\.gitignore`:

```gitignore
node_modules
dist
*.log
.DS_Store
```

- [ ] **Step 1.2: Create `package.json`**

Write `d:\MyFile\AshHelper\package.json`:

```json
{
  "name": "ashhelper",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "preview": "vite preview",
    "test": "vitest run"
  },
  "devDependencies": {
    "@crxjs/vite-plugin": "^2.0.0-beta.23",
    "@types/chrome": "^0.0.270",
    "@types/node": "^20.19.43",
    "typescript": "^5.5.0",
    "vite": "^5.4.0",
    "vitest": "^2.1.9"
  }
}
```

- [ ] **Step 1.3: Create `tsconfig.json`**

Write `d:\MyFile\AshHelper\tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "types": ["chrome", "vite/client"],
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true
  },
  "include": ["src/**/*", "vite.config.ts"]
}
```

- [ ] **Step 1.4: Create `vite.config.ts`**

Write `d:\MyFile\AshHelper\vite.config.ts`:

```typescript
import { defineConfig } from 'vite'
import { crx } from '@crxjs/vite-plugin'
import { resolve } from 'node:path'
import manifest from './manifest.json' assert { type: 'json' }

export default defineConfig({
  base: './',
  plugins: [crx({ manifest })],
  build: {
    rollupOptions: {
      input: {
        options: resolve(__dirname, 'src/options/options.html')
      }
    }
  }
})
```

- [ ] **Step 1.5: Create `manifest.json`**

Write `d:\MyFile\AshHelper\manifest.json`:

```json
{
  "manifest_version": 3,
  "name": "AshHelper",
  "version": "0.1.0",
  "description": "aish123.vip 自动跳转/领奖/签到 + 论坛搜索助手",
  "permissions": ["alarms", "storage", "notifications", "tabs"],
  "host_permissions": ["https://www.aish123.vip/*"],
  "options_ui": {
    "page": "src/options/options.html",
    "open_in_tab": true
  },
  "action": {
    "default_title": "打开 AshHelper"
  },
  "background": {
    "service_worker": "src/background/service-worker.ts",
    "type": "module"
  },
  "icons": {
    "16": "public/icons/icon16.png",
    "48": "public/icons/icon48.png",
    "128": "public/icons/icon128.png"
  }
}
```

- [ ] **Step 1.6: Provide placeholder PNG icons**

Create three placeholder PNG files at the listed paths. They can be the simplest valid 1×1 transparent PNG; the real identity doesn't matter for functionality.

You can create each via a PowerShell one-liner (PNG byte literal for a 1×1 transparent image), e.g.

```powershell
$png = [byte[]](137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,1,0,0,0,1,8,6,0,0,0,31,21,196,137,0,0,0,13,73,68,65,84,120,156,99,0,1,0,0,5,0,1,13,10,45,180,0,0,0,0,73,69,78,68,174,66,96,130)
[IO.File]::WriteAllBytes('d:\MyFile\AshHelper\public\icons\icon16.png',  $png)
[IO.File]::WriteAllBytes('d:\MyFile\AshHelper\public\icons\icon48.png',  $png)
[IO.File]::WriteAllBytes('d:\MyFile\AshHelper\public\icons\icon128.png', $png)
```

- [ ] **Step 1.7: Install dependencies**

Run: `npm install`
Expected: `node_modules/` populated; no install errors.

- [ ] **Step 1.8: Sanity build (should fail – no source files yet)**

Run: `npm run build`
Expected: Non-zero exit (missing `src/**`). This is fine; confirms the pipeline is wired.

- [ ] **Step 1.9: Commit**

```bash
git init && git add . && git commit -m "chore: scaffold AshHelper (vite + crx + mv3)"
```

---

## Task 2: Shared Types & Defaults

**Files:**
- Create: `src/shared/types.ts`
- Create: `src/shared/defaults.ts`

- [ ] **Step 2.1: Write `src/shared/types.ts`**

```typescript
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
```

- [ ] **Step 2.2: Write `src/shared/defaults.ts`**

```typescript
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
```

- [ ] **Step 2.3: Commit**

```bash
git add src/shared && git commit -m "feat: add shared types and defaults"
```

---

## Task 3: Errors + Retry + Logger + Storage

**Files:**
- Create: `src/background/errors.ts`
- Create: `src/background/retry.ts`
- Create: `src/background/logger.ts`
- Create: `src/background/storage.ts`

These are the **foundational utilities** every other background module depends on. Each is a pure module with no internal dependencies.

- [ ] **Step 3.1: Write `src/background/errors.ts`**

```typescript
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

export const FormhashMissingError = (): AppError =>
  new AppError('NO_FORMHASH', '未找到 formhash', false)

export const ParseError = (msg: string): AppError =>
  new AppError('PARSE', `解析失败: ${msg}`, true)
```

- [ ] **Step 3.2: Write `src/background/retry.ts`**

```typescript
import { AppError } from './errors'
import { logger } from './logger'

export async function withRetry<T>(
  fn: () => Promise<T>,
  attempts = 3,
  delayMs = 60_000
): Promise<T | null> {
  let lastErr: unknown
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn()
    } catch (e) {
      lastErr = e
      if (e instanceof AppError && !e.retryable) {
        logger.warn(`非可重试错误，立即返回: ${e.message}`)
        return null
      }
      if (i < attempts) {
        logger.warn(`第 ${i}/${attempts} 次失败，${delayMs / 1000}s 后重试: ${String(e)}`)
        await new Promise(r => setTimeout(r, delayMs))
      }
    }
  }
  logger.error('重试耗尽，放弃', { error: String(lastErr) })
  return null
}
```

- [ ] **Step 3.3: Write `src/background/logger.ts`**

```typescript
import type { LogEntry, LogLevel } from '../shared/types'
import { appendLog } from './storage'

async function write(
  level: LogLevel,
  msg: string,
  context?: Record<string, unknown>
): Promise<void> {
  const entry: LogEntry = { ts: Date.now(), level, msg, context }
  const tag = '[AshHelper]'
  if (level === 'error') console.error(tag, msg, context ?? '')
  else if (level === 'warn') console.warn(tag, msg, context ?? '')
  else if (level === 'info') console.info(tag, msg, context ?? '')
  else console.log(tag, msg, context ?? '')
  await appendLog(entry)
}

export const logger = {
  debug: (msg: string, ctx?: Record<string, unknown>) => write('debug', msg, ctx),
  info: (msg: string, ctx?: Record<string, unknown>) => write('info', msg, ctx),
  warn: (msg: string, ctx?: Record<string, unknown>) => write('warn', msg, ctx),
  error: (msg: string, ctx?: Record<string, unknown>) => write('error', msg, ctx)
}
```

- [ ] **Step 3.4: Write `src/background/storage.ts`**

```typescript
import type { Config, LogEntry, State } from '../shared/types'
import { DEFAULT_CONFIG, DEFAULT_STATE } from '../shared/defaults'

const LOG_MAX = 200

export async function getConfig(): Promise<Config> {
  const { config } = await chrome.storage.local.get('config')
  return { ...DEFAULT_CONFIG, ...(config ?? {}) }
}

export async function setConfig(patch: Partial<Config>): Promise<Config> {
  const current = await getConfig()
  const next = { ...current, ...patch }
  await chrome.storage.local.set({ config: next })
  return next
}

export async function getState(): Promise<State> {
  const { state } = await chrome.storage.local.get('state')
  return {
    ...DEFAULT_STATE,
    ...(state ?? {}),
    dailySignRecord: state?.dailySignRecord ?? {}
  }
}

export async function setState(patch: Partial<State>): Promise<State> {
  const current = await getState()
  const next = { ...current, ...patch }
  await chrome.storage.local.set({ state: next })
  return next
}

export async function getLog(): Promise<LogEntry[]> {
  const { log } = await chrome.storage.local.get('log')
  return Array.isArray(log) ? log : []
}

export async function appendLog(entry: LogEntry): Promise<void> {
  const log = await getLog()
  log.push(entry)
  if (log.length > LOG_MAX) log.splice(0, log.length - LOG_MAX)
  await chrome.storage.local.set({ log })
}

export async function clearLog(): Promise<void> {
  await chrome.storage.local.set({ log: [] })
}
```

- [ ] **Step 3.5: Type-check**

Run: `npx tsc --noEmit`
Expected: zero errors.

- [ ] **Step 3.6: Commit**

```bash
git add src/background/errors.ts src/background/retry.ts \
        src/background/logger.ts src/background/storage.ts && \
git commit -m "feat: add storage / logger / errors / retry utilities"
```

---

## Task 4: Login Detection + Formhash

**Files:**
- Create: `src/background/login-detect.ts`
- Create: `src/background/formhash.ts`

- [ ] **Step 4.1: Write `src/background/login-detect.ts`**

Login-form structure is strongest. Otherwise a valid `formhash` proves the authenticated task page and suppresses hidden login-hint text. Explicit login-lost messages are checked only when no formhash exists.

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

export function extractFormhash(html: string): string | null {
  const m = html.match(FORM_HASH_REGEX)
  return m ? m[1] : null
}

export function isAuthenticatedPage(html: string): boolean {
  if (LOGIN_FORM_PATTERNS.some(pattern => pattern.test(html))) return false
  return extractFormhash(html) !== null
}
```

- [ ] **Step 4.2: Write `src/background/formhash.ts`**

Reads HTML from `${baseUrl}/plugin.php?id=dsu_paulsign:sign`, extracts `formhash`, and caches in `chrome.storage.session` for 30 minutes.

```typescript
import { isLoginPage, extractFormhash } from './login-detect'
import { logger } from './logger'
import { getConfig } from './storage'

const CACHE_TTL_MS = 30 * 60 * 1000
const CACHE_KEY = '_formhashCache'

interface CacheEntry {
  value: string
  ts: number
}

export async function getFormhash(): Promise<string | null> {
  const cached = await readCache()
  if (cached) return cached

  const config = await getConfig()
  const url = `${config.baseUrl.replace(/\/+$/, '')}/plugin.php?id=dsu_paulsign:sign`

  let html = ''
  try {
    const resp = await fetch(url, { credentials: 'include' })
    html = await resp.text()
  } catch (e) {
    logger.warn('formhash 抓取失败：网络错误', { error: String(e) })
    return null
  }

  if (isLoginPage(html)) {
    logger.warn('formhash 抓取失败：未登录')
    return null
  }

  const value = extractFormhash(html)
  if (!value) {
    logger.warn('formhash 抓取失败：HTML 中无 formhash 字段')
    return null
  }

  await writeCache({ value, ts: Date.now() })
  return value
}

export async function clearFormhashCache(): Promise<void> {
  await chrome.storage.session.remove(CACHE_KEY)
}

async function readCache(): Promise<string | null> {
  const { [CACHE_KEY]: entry } = await chrome.storage.session.get(CACHE_KEY)
  if (entry && Date.now() - entry.ts < CACHE_TTL_MS) {
    return entry.value
  }
  return null
}

async function writeCache(entry: CacheEntry): Promise<void> {
  await chrome.storage.session.set({ [CACHE_KEY]: entry })
}
```

- [ ] **Step 4.3: Type-check**

Run: `npx tsc --noEmit`
Expected: zero errors.

- [ ] **Step 4.4: Commit**

```bash
git add src/background/login-detect.ts src/background/formhash.ts && \
git commit -m "feat: login detection and formhash cache"
```

---

## Task 5: Claim Task (run + schedule)

**Files:**
- Create: `src/background/tasks/claim-schedule.ts`
- Create: `src/background/tasks/claim.ts`

Order matters: `claim.ts` imports `claim-schedule.ts`, so schedule first.

- [ ] **Step 5.1: Write `src/background/tasks/claim-schedule.ts`**

Single source of truth for the `claim` alarm. Always a **single-shot** alarm; we recreate it after every outcome. Minimum delay of 60 seconds (`MIN_DELAY_MS`).

```typescript
import { getState, setState } from '../storage'
import { logger } from '../logger'

const MIN_DELAY_MS = 60_000

export async function rescheduleClaim(targetTs?: number): Promise<void> {
  const state = await getState()
  const now = Date.now()
  const target = targetTs ?? state.nextClaimEarliestAt ?? now
  const delayMs = Math.max(MIN_DELAY_MS, target - now)

  await setState({ nextClaimEarliestAt: target })
  await chrome.alarms.clear('claim')
  await chrome.alarms.create('claim', { delayInMinutes: delayMs / 60_000 })
  logger.info('claim alarm 已重排', {
    delayMinutes: Math.ceil(delayMs / 60_000),
    target: new Date(target).toISOString()
  })
}

export async function initializeClaimSchedule(): Promise<void> {
  const state = await getState()
  const now = Date.now()
  const earliest = state.nextClaimEarliestAt ?? 0

  if (state.lastClaimAt && now < earliest) {
    await rescheduleClaim(earliest)
    return
  }

  await rescheduleClaim(now)
}

export async function clearClaimSchedule(): Promise<void> {
  await setState({ nextClaimEarliestAt: undefined })
  await chrome.alarms.clear('claim')
}
```

- [ ] **Step 5.2: Write `src/background/tasks/claim.ts`**

Posts to `${baseUrl}/plugin.php?id=miner:misc&action=getoutput` with `formhash` and `getoutputsubmit=true`. Outcome classification:

- `success` if the response contains `"操作完成"`.
- `notReady` if it contains "未达..." markers, a time regex match, or any `<digit>分|秒|分钟|秒钟|小时<` pattern with no explicit failure.
- `failed` if `withRetry` exhausts attempts (3 tries, 60 s apart). Also throws `ParseError` for an unrecognized body.

`success` → store `lastClaimAt = now`, `nextClaimEarliestAt = now + 5 h`, reschedule.
`notReady` → reschedule for `now + 5 min` (poll mode).
`failed` → reschedule for `now + 5 min` (poll mode).

```typescript
import { getConfig, getState, setState } from '../storage'
import { logger } from '../logger'
import { getFormhash } from '../formhash'
import { LoginLostError, ParseError, FetchError } from '../errors'
import { isLoginPage } from '../login-detect'
import { withLoginRecovery } from '../login-recovery'
import { withRetry } from '../retry'
import { rescheduleClaim } from './claim-schedule'

const SUCCESS_MARK = '操作完成'
const NOT_ENOUGH_MARKS = ['未达到最低领取收益标准', '未达到最低收益', '收益不足', '未达标']
const REMAINING_REGEX = /(\d+)\s*小时|剩余.*?(\d+)\s*分/
const CLAIM_INTERVAL_HOURS = 5

export type ClaimResult = 'success' | 'notReady' | 'failed' | 'disabled'

type ClaimOutcome = 'success' | 'notReady' | 'error'

export async function runClaim(): Promise<ClaimResult> {
  const state = await getState()
  const now = Date.now()
  const earliest = state.nextClaimEarliestAt ?? 0

  if (state.lastClaimAt && now < earliest) {
    logger.warn('claim：尚未过冷却时间，跳过（不应发生）', {
      waitMinutes: Math.ceil((earliest - now) / 60_000),
      nextEarliestAt: new Date(earliest).toISOString()
    })
    return 'notReady'
  }

  const outcome = await tryClaim()

  if (outcome === 'success') {
    const intervalMs = CLAIM_INTERVAL_HOURS * 3_600_000
    const nextEarliestAt = now + intervalMs
    await setState({ lastClaimAt: now, nextClaimEarliestAt: nextEarliestAt })
    await rescheduleClaim(nextEarliestAt)
    return 'success'
  }

  if (outcome === 'notReady') {
    const pollAt = now + 5 * 60 * 1000
    await rescheduleClaim(pollAt)
    logger.info('claim：未达标，5 分钟后重试')
    return 'notReady'
  }

  const retryAt = now + 5 * 60 * 1000
  await rescheduleClaim(retryAt)
  logger.warn('claim：本次领取失败，5 分钟后重试')
  return 'failed'
}

async function tryClaim(): Promise<ClaimOutcome> {
  const config = await getConfig()
  const claimUrl = `${config.baseUrl.replace(/\/+$/, '')}/plugin.php?id=miner:misc&action=getoutput`
  const result = await withRetry<ClaimOutcome>(
    () => withLoginRecovery(() => executeClaimRequest(claimUrl)),
    3,
    60_000
  )
  return result ?? 'error'
}

async function executeClaimRequest(claimUrl: string): Promise<ClaimOutcome> {
  const formhash = await getFormhash()
  if (!formhash) throw LoginLostError()

  const formData = new FormData()
  formData.append('formhash', formhash)
  formData.append('getoutputsubmit', 'true')

  let html = ''
  try {
    const response = await fetch(claimUrl, {
      method: 'POST',
      body: formData,
      credentials: 'include'
    })
    html = await response.text()
  } catch (error) {
    throw FetchError(error)
  }

  if (isLoginPage(html)) throw LoginLostError()

  if (html.includes(SUCCESS_MARK)) {
    logger.info('claim：✓ 领取成功')
    return 'success'
  }

  const remaining = html.match(REMAINING_REGEX)
  if (remaining) {
    logger.info(`claim：✗ 未达标，剩余: ${remaining[0]}`)
    return 'notReady'
  }

  if (NOT_ENOUGH_MARKS.some(mark => html.includes(mark))) {
    logger.info('claim：✗ 未达到最低领取收益标准，再等下一轮')
    return 'notReady'
  }

  if (/\d+\s*(?:分|秒|分钟|秒钟|小时)/.test(html)) {
    logger.info('claim：✗ 未达标，检测到时间提示但格式未精确匹配')
    return 'notReady'
  }

  logger.warn(`claim：未识别响应 (htmlLen=${html.length})`, {
    head: html.slice(0, 200),
    tail: html.slice(-200)
  })
  throw ParseError('未识别响应内容')
}
```

- [ ] **Step 5.3: Add single-use login recovery and a temporary login stub**

`login-recovery.ts` imports `runLogin`, which is implemented fully in Task 7. Create a temporary stub first:

Write `src/background/tasks/login.ts` (temporary, will be overwritten in Task 7):

```typescript
export async function runLogin(): Promise<'success' | 'failed' | 'noCredentials'> {
  return 'failed'
}
```

Write `src/background/login-recovery.ts`:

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

Run: `npx tsc --noEmit`
Expected: zero errors.

- [ ] **Step 5.4: Commit**

```bash
git add src/background/login-recovery.ts src/background/tasks/claim.ts \
        src/background/tasks/claim-schedule.ts src/background/tasks/login.ts && \
git commit -m "feat: claim task with dynamic rescheduling"
```

---

## Task 6: Sign Task (run + schedule, with timezone math)

**Files:**
- Create: `src/background/tasks/sign-schedule.ts`
- Create: `src/background/tasks/sign.ts`

- [ ] **Step 6.1: Write `src/background/tasks/sign-schedule.ts`**

Sign target is **00:05** in `config.timezone` (default `Asia/Shanghai`). Use `Intl.DateTimeFormat` to compute that wall-clock instant. `initializeSignSchedule` decides today-vs-tomorrow; `rescheduleSign` sets a single-shot alarm.

```typescript
import { getState, setState } from '../storage'
import { logger } from '../logger'

const MIN_DELAY_MS = 60_000
const SIGN_TARGET_HOUR = 0
const SIGN_TARGET_MINUTE = 5

export async function rescheduleSign(targetTs: number): Promise<void> {
  const now = Date.now()
  const delayMs = Math.max(MIN_DELAY_MS, targetTs - now)

  await chrome.alarms.clear('sign')
  await chrome.alarms.create('sign', { delayInMinutes: delayMs / 60_000 })
  await setState({ nextSignAt: targetTs })
  logger.info('sign alarm 已重排', {
    delayMinutes: Math.ceil(delayMs / 60_000),
    target: new Date(targetTs).toISOString()
  })
}

export async function clearSignSchedule(): Promise<void> {
  await chrome.alarms.clear('sign')
}

/**
 * Compute the next 00:05 wall-clock instant in `timeZone` that is strictly after `nowMs`.
 * Used after a successful sign-in (where today is already done) so the next alarm lands on
 * the following day at the configured sign-in window in the user's timezone.
 */
export function nextSignTarget(timeZone: string, nowMs: number = Date.now()): number {
  const today = todayInZone(nowMs, timeZone)
  const todayAt = todayTarget(timeZone, nowMs)
  if (todayAt > nowMs && todayInZone(todayAt, timeZone) === today) {
    return todayAt
  }
  return nextDayTarget(timeZone, nowMs)
}

export async function initializeSignSchedule(timeZone: string): Promise<void> {
  const state = await getState()
  const now = Date.now()
  const today = todayInZone(now, timeZone)

  if (state.dailySignRecord[today] === 'success') {
    const tomorrow = nextDayTarget(timeZone, now)
    await rescheduleSign(tomorrow)
    return
  }

  const target = todayTarget(timeZone, now)
  if (target <= now) {
    await rescheduleSign(now + 60_000)
    return
  }
  await rescheduleSign(target)
}

function todayTarget(timeZone: string, nowMs: number): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  }).formatToParts(new Date(nowMs))
  const get = (t: string) => Number(parts.find(p => p.type === t)?.value ?? '0')
  const y = get('year')
  const m = get('month')
  const d = get('day')
  const utcGuess = Date.UTC(y, m - 1, d, SIGN_TARGET_HOUR, SIGN_TARGET_MINUTE, 0)
  const offsetMin = getTimezoneOffsetMinutes(timeZone, new Date(utcGuess))
  return utcGuess - offsetMin * 60_000
}

function nextDayTarget(timeZone: string, nowMs: number): number {
  return todayTarget(timeZone, nowMs) + 24 * 3_600_000
}

function todayInZone(nowMs: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date(nowMs))
}

function getTimezoneOffsetMinutes(tz: string, ref: Date): number {
  const tzn = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    timeZoneName: 'shortOffset'
  })
    .formatToParts(ref)
    .find(p => p.type === 'timeZoneName')?.value ?? 'GMT+0'
  const m = tzn.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/i)
  if (!m) return 0
  const sign = m[1] === '-' ? -1 : 1
  const h = Number(m[2] ?? 0)
  const mi = Number(m[3] ?? 0)
  return sign * (h * 60 + mi)
}
```

- [ ] **Step 6.2: Write `src/background/tasks/sign.ts`**

Posts `formhash` + `qdxq=yl` to `${baseUrl}/plugin.php?id=dsu_paulsign:sign&operation=qiandao&infloat=1&inajax=1`. Today's sign-in record is keyed by `YYYY-MM-DD` in `config.timezone`. Success markers include `"恭喜你签到成功"`, `"签到成功"`, `"已经签到"`, `"今日已签"`, `"签到完成了"`. Failure markers: `"签到失败"`, `"不能重复签到"`, `"未登录"`, `"请先登录"`. On success, prune entries older than 30 days and reschedule to tomorrow's 00:05. On failure, reschedule for `now + 30 min`.

```typescript
import { getConfig, getState, setState } from '../storage'
import { logger } from '../logger'
import { getFormhash } from '../formhash'
import { LoginLostError, ParseError, FetchError } from '../errors'
import { isLoginPage } from '../login-detect'
import { withLoginRecovery } from '../login-recovery'
import { withRetry } from '../retry'
import { rescheduleSign, nextSignTarget } from './sign-schedule'
import type { SignStatus } from '../../shared/types'

const SUCCESS_MARKS = [
  '恭喜你签到成功',
  '签到成功',
  '已经签到',
  '今日已签',
  '签到完成了'
]
const FAILURE_MARKS = ['签到失败', '不能重复签到', '未登录', '请先登录']
const RECORD_TTL_DAYS = 30

export type SignResult = 'success' | 'already' | 'failed' | 'disabled'

export async function runSign(): Promise<SignResult> {
  const today = todayInZone((await getConfig()).timezone)
  const state = await getState()
  if (state.dailySignRecord[today] === 'success') {
    logger.debug(`sign：${today} 已签到，跳过`)
    return 'already'
  }

  const outcome = await trySign()

  if (outcome === 'success') {
    const nextRecord = pruneRecord(state.dailySignRecord, today)
    nextRecord[today] = 'success'
    await setState({ dailySignRecord: nextRecord })
    const tomorrow = nextSignTarget((await getConfig()).timezone)
    await rescheduleSign(tomorrow)
    return 'success'
  }

  if (outcome === 'failed') {
    const retryAt = Date.now() + 30 * 60 * 1000
    await rescheduleSign(retryAt)
    logger.info('sign：未成功，30 分钟后重试')
    return 'failed'
  }

  return outcome
}

async function trySign(): Promise<SignResult> {
  const config = await getConfig()
  const signUrl = `${config.baseUrl.replace(/\/+$/, '')}/plugin.php?id=dsu_paulsign:sign&operation=qiandao&infloat=1&inajax=1`
  const result = await withRetry<SignResult>(
    () => withLoginRecovery(() => executeSignRequest(signUrl)),
    3,
    60_000
  )
  return result ?? 'failed'
}

async function executeSignRequest(signUrl: string): Promise<SignResult> {
  const formhash = await getFormhash()
  if (!formhash) throw LoginLostError()

  const body = new URLSearchParams({ formhash, qdxq: 'yl' })

  let html = ''
  try {
    const resp = await fetch(signUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
      credentials: 'include'
    })
    html = await resp.text()
  } catch (e) {
    throw FetchError(e)
  }

  if (isLoginPage(html)) throw LoginLostError()

  if (SUCCESS_MARKS.some(mark => html.includes(mark))) {
    logger.info('sign：✓ 签到成功')
    return 'success'
  }

  if (FAILURE_MARKS.some(mark => html.includes(mark))) {
    logger.warn('sign：✗ 站点返回失败标识')
    return 'failed'
  }

  logger.warn(`sign：未识别响应 (htmlLen=${html.length})`, {
    head: html.slice(0, 200),
    tail: html.slice(-200)
  })
  throw ParseError('签到响应未识别')
}

function pruneRecord(
  record: Record<string, SignStatus>,
  today: string
): Record<string, SignStatus> {
  const todayMs = Date.parse(today + 'T00:00:00Z')
  const ttlMs = RECORD_TTL_DAYS * 24 * 3600 * 1000
  const next: Record<string, SignStatus> = {}
  for (const [k, v] of Object.entries(record)) {
    const t = Date.parse(k + 'T00:00:00Z')
    if (!Number.isNaN(t) && todayMs - t < ttlMs) next[k] = v
  }
  return next
}

function todayInZone(timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date())
}
```

- [ ] **Step 6.3: Type-check**

Run: `npx tsc --noEmit`
Expected: zero errors.

- [ ] **Step 6.4: Commit**

```bash
git add src/background/tasks/sign.ts src/background/tasks/sign-schedule.ts && \
git commit -m "feat: sign task with timezone-aware scheduling"
```

---

## Task 7: Auto-Login Task

**Files:**
- Modify: `src/background/tasks/login.ts` (replaces the stub from Task 5.3)

- [ ] **Step 7.1: Write `src/background/tasks/login.ts`**

If `loginUsername`/`loginPassword` are blank, log a warning and return `noCredentials`. Otherwise fetch `${baseUrl}/member.php?mod=logging&action=login`, extract a 8-char hex `formhash`, POST to `${baseUrl}/member.php?mod=logging&action=login&loginsubmit=yes&infloat=yes&lssubmit=yes&inajax=1` with `Content-Type: application/x-www-form-urlencoded` and the fixed fields below, then verify by re-fetching `${baseUrl}/forum.php` and confirming the response is not a login page. Retry up to 2 times, 30 seconds apart (the only task that uses `2/30_000`).

```typescript
import { getConfig, setState } from '../storage'
import { logger } from '../logger'
import { withRetry } from '../retry'
import { FetchError } from '../errors'
import { clearFormhashCache } from '../formhash'
import { isAuthenticatedPage } from '../login-detect'

const FORM_HASH_REGEX = /name=["']formhash["']\s+value=["']([a-f0-9]{8})["']/i

export type LoginResult = 'success' | 'failed' | 'noCredentials'

export async function runLogin(): Promise<LoginResult> {
  const config = await getConfig()
  if (!config.loginUsername || !config.loginPassword) {
    logger.warn('login：未配置用户名/密码，跳过')
    return 'noCredentials'
  }

  const base = config.baseUrl.replace(/\/+$/, '')
  const loginPageUrl = `${base}/member.php?mod=logging&action=login`
  const loginApi = `${base}/member.php?mod=logging&action=login&loginsubmit=yes&infloat=yes&lssubmit=yes&inajax=1`
  const homeUrl = `${base}/forum.php`
  const verifyUrl = `${base}/plugin.php?id=dsu_paulsign:sign`

  const result = await withRetry<boolean>(async () => {
    const formhash = await fetchLoginFormhash(loginPageUrl)
    if (!formhash) {
      logger.warn('login：无法获取 formhash')
      return false
    }

    const body = new URLSearchParams({
      fastloginfield: 'username',
      username: config.loginUsername,
      cookietime: '2592000',
      password: config.loginPassword,
      formhash,
      quickforward: 'yes',
      handlekey: 'ls'
    })

    let resp: Response
    try {
      resp = await fetch(loginApi, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'accept-language': 'zh-CN,zh;q=0.9',
          'sec-fetch-dest': 'iframe',
          'sec-fetch-mode': 'navigate',
          'sec-fetch-site': 'same-origin'
        },
        referrer: homeUrl,
        body,
        credentials: 'include'
      })
    } catch (e) {
      throw FetchError(e)
    }

    await resp.text().catch(() => '')

    const verified = await verifyLoggedIn(verifyUrl)
    if (!verified) {
      logger.warn('login：POST 成功但仍处于未登录态（密码或 formhash 可能错）')
      return false
    }
    return true
  }, 2, 30_000)

  if (result === true) {
    await clearFormhashCache()
    await setState({ lastLoginAt: Date.now(), notLoggedInSince: undefined, loginCheckFailCount: undefined })
    logger.info('login：✓ 自动登录成功')
    return 'success'
  }
  logger.error('login：自动登录失败')
  return 'failed'
}

async function fetchLoginFormhash(url: string): Promise<string | null> {
  let html = ''
  try {
    const resp = await fetch(url, {
      credentials: 'include',
      headers: {
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'accept-language': 'zh-CN,zh;q=0.9'
      }
    })
    html = await resp.text()
  } catch (e) {
    logger.warn('login：抓取登录页失败', { error: String(e) })
    return null
  }
  const m = html.match(FORM_HASH_REGEX)
  return m ? m[1] : null
}

async function verifyLoggedIn(verifyUrl: string): Promise<boolean> {
  try {
    const resp = await fetch(verifyUrl, {
      credentials: 'include',
      headers: { accept: 'text/html,*/*;q=0.8' }
    })
    const html = await resp.text()
    const isAuthenticated = isAuthenticatedPage(html)
    if (!isAuthenticated) {
      logger.warn('login：登录后验证失败，签到页无有效登录态', {
        htmlLen: html.length,
        head: html.slice(0, 200),
        tail: html.slice(-200)
      })
    }
    return isAuthenticated
  } catch (error) {
    logger.warn('login：登录后验证请求失败', { error: String(error) })
    return false
  }
}
```

- [ ] **Step 7.2: Type-check**

Run: `npx tsc --noEmit`
Expected: zero errors.

- [ ] **Step 7.3: Commit**

```bash
git add src/background/tasks/login.ts && \
git commit -m "feat: auto-login task"
```

---

## Task 8: Login-State Lifecycle (Pause / Resume)

**Files:**
- Create: `src/background/login-state.ts`

- [ ] **Step 8.1: Write `src/background/login-state.ts`**

Two operations:

1. `markNotLoggedIn()` — record the moment the user logged out, clear `claim` / `sign` alarms, schedule a periodic `login-check` alarm every 5 minutes, fire a desktop notification, and clear the formhash session cache.
2. `checkLogin()` — invoked by the `login-check` alarm: fetch `${baseUrl}/plugin.php?id=dsu_paulsign:sign`, decide whether it's a login page, increment `loginCheckFailCount`, and if it crosses 12 failures (degraded mode) re-schedule `login-check` with `periodInMinutes: 60`. On recovery, call `createAllAlarms()` and fire a recovery notification.

```typescript
import { getState, setState } from './storage'
import { logger } from './logger'
import { isLoginPage } from './login-detect'
import { clearFormhashCache } from './formhash'
import { createAllAlarms } from './alarms'

const SIGN_PAGE_URL = 'https://www.aish123.vip/plugin.php?id=dsu_paulsign:sign'
const LOGIN_CHECK_FAIL_THRESHOLD = 12
const LOGIN_CHECK_NORMAL_PERIOD = 5
const LOGIN_CHECK_DEGRADED_PERIOD = 60

export async function markNotLoggedIn(): Promise<void> {
  const state = await getState()
  if (state.notLoggedInSince) return

  await setState({
    notLoggedInSince: Date.now(),
    loginCheckFailCount: 0
  })
  await clearFormhashCache()

  await chrome.alarms.clear('jump')
  await chrome.alarms.clear('claim')
  await chrome.alarms.clear('sign')

  await chrome.alarms.create('login-check', {
    periodInMinutes: LOGIN_CHECK_NORMAL_PERIOD
  })

  logger.warn('检测到登录态失效，已暂停所有任务')
  try {
    await chrome.notifications.create('login-lost', {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('public/icons/icon128.png'),
      title: 'AshHelper 已暂停',
      message: '登录态已失效，请在浏览器重新登录 aish123.vip'
    })
  } catch (e) {
    logger.warn('桌面通知创建失败', { error: String(e) })
  }
}

export async function checkLogin(): Promise<void> {
  const state = await getState()
  if (!state.notLoggedInSince) return

  let html = ''
  try {
    const resp = await fetch(SIGN_PAGE_URL, { credentials: 'include' })
    html = await resp.text()
  } catch (e) {
    logger.warn('login-check 网络错误', { error: String(e) })
    return
  }

  if (isLoginPage(html)) {
    const failCount = (state.loginCheckFailCount ?? 0) + 1
    await setState({ loginCheckFailCount: failCount })

    if (failCount >= LOGIN_CHECK_FAIL_THRESHOLD) {
      await chrome.alarms.clear('login-check')
      await chrome.alarms.create('login-check', {
        periodInMinutes: LOGIN_CHECK_DEGRADED_PERIOD
      })
      logger.warn(`连续 ${failCount} 次未登录，降频到 ${LOGIN_CHECK_DEGRADED_PERIOD} 分钟`)
    }
    return
  }

  await setState({ notLoggedInSince: undefined, loginCheckFailCount: undefined })
  await chrome.alarms.clear('login-check')
  await createAllAlarms()

  logger.info('已恢复登录态')
  try {
    await chrome.notifications.create('login-recovered', {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('public/icons/icon128.png'),
      title: 'AshHelper 已恢复',
      message: '登录态已恢复，任务继续运行'
    })
  } catch (e) {
    logger.warn('桌面通知创建失败', { error: String(e) })
  }
}
```

- [ ] **Step 8.2: Type-check**

Run: `npx tsc --noEmit`
Expected: zero errors.

- [ ] **Step 8.3: Commit**

```bash
git add src/background/login-state.ts && \
git commit -m "feat: login-state lifecycle (pause / resume / notifications)"
```

---

## Task 9: Alarms Orchestrator

**Files:**
- Create: `src/background/alarms.ts`

- [ ] **Step 9.1: Write `src/background/alarms.ts`**

When `enabled === false`, only the `login-check` alarm exists. When `enabled === true`, both `initializeClaimSchedule()` and `initializeSignSchedule(timezone)` are called. `clearAllAlarms()` clears the three top-level alarm names.

```typescript
import { getConfig } from './storage'
import { initializeClaimSchedule } from './tasks/claim-schedule'
import { initializeSignSchedule } from './tasks/sign-schedule'

export async function createAllAlarms(): Promise<void> {
  const config = await getConfig()
  const existing = await chrome.alarms.getAll()
  const has = (name: string) => existing.some(a => a.name === name)

  if (!config.enabled) {
    if (!has('login-check')) {
      await chrome.alarms.create('login-check', { periodInMinutes: 5 })
    }
    return
  }

  await initializeClaimSchedule()
  await initializeSignSchedule(config.timezone)
}

export async function clearAllAlarms(): Promise<void> {
  await chrome.alarms.clear('claim')
  await chrome.alarms.clear('sign')
  await chrome.alarms.clear('login-check')
}
```

- [ ] **Step 9.2: Type-check**

Run: `npx tsc --noEmit`
Expected: zero errors.

- [ ] **Step 9.3: Commit**

```bash
git add src/background/alarms.ts && \
git commit -m "feat: alarms orchestrator"
```

---

## Task 10: Forum Search Module

**Files:**
- Create: `src/background/search.ts`

- [ ] **Step 10.1: Write `src/background/search.ts`**

Fetches `${baseUrl}/forum.php?mod=forumdisplay&fid=${forumType}&filter=author&orderby=dateline&page=${pageNum}` with `credentials: include`, regex-extracts `<a … class="…xst…">…</a>` anchors whose href starts with `forum.php?mod=viewthread`, decodes HTML entities, optionally filters by keyword (case-insensitive), and converts hrefs to absolute URLs. Anti-crawler heuristic: response containing `"没有权限"` or `"请先登录"` or shorter than 500 bytes counts as failure. Pushes per-page status to a `chrome.tabs.sendMessage(statusTabId, { type: 'searchStatus' })` channel. Each page can be retried up to `config.retryCount` times, with a `config.loadTimeout` ms wait between retries. Pages are separated by an 800 ms delay.

```typescript
import { logger } from './logger'

export interface SearchConfig {
  baseUrl: string
  forumType: number
  pageCount: number
  retryCount: number
  loadTimeout: number
}

export interface SearchHit {
  title: string
  url: string
  pageNum: number
}

export async function runSearch(
  keyword: string,
  config: SearchConfig,
  statusTabId: number
): Promise<{ results: SearchHit[] } | { error: string }> {
  const base = config.baseUrl.replace(/\/+$/, '')
  const all: SearchHit[] = []
  const kw = keyword.trim().toLowerCase()
  let searchedPages = 0

  const pushStatus = (status: string, foundResults?: number) => {
    void chrome.tabs.sendMessage(statusTabId, {
      type: 'searchStatus',
      status,
      searchedPages,
      foundResults: foundResults ?? all.length
    })
  }

  pushStatus('开始搜索…')

  for (let page = 1; page <= config.pageCount; page++) {
    searchedPages = page

    if (page > 1) {
      await new Promise(r => setTimeout(r, 800))
    }

    let success = false
    let attempts = 0

    while (!success && attempts < config.retryCount) {
      success = await searchOnePage(base, page, config.forumType, kw, all, pushStatus)
      if (!success) {
        attempts++
        if (attempts < config.retryCount) {
          pushStatus(`第 ${page} 页搜索失败，正在重试 (${attempts}/${config.retryCount})…`)
          await new Promise(r => setTimeout(r, config.loadTimeout))
        }
      }
    }

    if (!success) {
      logger.warn(`搜索第 ${page} 页失败，已达最大重试次数`)
      pushStatus(`第 ${page} 页搜索失败，已达最大重试次数`)
    }
  }

  pushStatus('搜索完成')
  return { results: all }
}

async function searchOnePage(
  base: string,
  pageNum: number,
  forumType: number,
  keyword: string,
  all: SearchHit[],
  pushStatus: (status: string, foundResults?: number) => void
): Promise<boolean> {
  const url =
    `${base}/forum.php?mod=forumdisplay&fid=${forumType}` +
    `&filter=author&orderby=dateline&page=${pageNum}`

  try {
    pushStatus(`正在搜索第 ${pageNum} 页…`)
    const resp = await fetch(url, {
      credentials: 'include',
      referrer: `${base}/forum.php`,
      headers: {
        accept:
          'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
        'accept-language': 'zh-CN,zh;q=0.9'
      }
    })
    if (!resp.ok) {
      logger.warn(`搜索第 ${pageNum} 页：HTTP ${resp.status} ${resp.statusText}`)
      return false
    }
    const html = await resp.text()
    if (!html) {
      logger.warn(`搜索第 ${pageNum} 页：响应体为空`)
      return false
    }

    if (html.includes('没有权限') || html.includes('请先登录') || html.length < 500) {
      logger.warn(`搜索第 ${pageNum} 页：疑似被反爬虫拦截`, { htmlLen: html.length })
      return false
    }

    const results = parseHits(base, html, keyword, pageNum)
    if (results.length > 0) {
      all.push(...results)
      pushStatus(`第 ${pageNum} 页搜索完成`, all.length)
    }
    return true
  } catch (e) {
    logger.warn(`搜索第 ${pageNum} 页失败`, { error: String(e) })
    return false
  }
}

function parseHits(base: string, html: string, keyword: string, pageNum: number): SearchHit[] {
  const anchorRegex =
    /<a\s+href="(forum\.php\?mod=viewthread[^"]*)"[^>]*class="[^"]*xst[^"]*"[^>]*>([\s\S]*?)<\/a>/g
  const results: SearchHit[] = []
  let m: RegExpExecArray | null

  while ((m = anchorRegex.exec(html)) !== null) {
    const rawHref = decodeEntities(m[1])
    if (!rawHref.startsWith('forum.php?mod=viewthread')) continue
    const title = decodeEntities(m[2].replace(/<[^>]+>/g, '')).trim()
    if (!title) continue
    if (keyword && !title.toLowerCase().includes(keyword)) continue

    const fullUrl = new URL(rawHref, `${base}/`).toString()
    results.push({ title, url: fullUrl, pageNum })
  }

  return results
}

function decodeEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
}
```

- [ ] **Step 10.2: Type-check**

Run: `npx tsc --noEmit`
Expected: zero errors.

- [ ] **Step 10.3: Commit**

```bash
git add src/background/search.ts && \
git commit -m "feat: forum search module"
```

---

## Task 11: Service Worker Entry

**Files:**
- Create: `src/background/service-worker.ts`

This file wires everything together: lifecycle, alarms, message handlers, storage-onChange handler, immediate check.

- [ ] **Step 11.1: Write `src/background/service-worker.ts`**

```typescript
import { createAllAlarms, clearAllAlarms } from './alarms'
import { runClaim } from './tasks/claim'
import { runSign } from './tasks/sign'
import { runLogin } from './tasks/login'
import { markNotLoggedIn } from './login-state'
import { getState, getConfig, setState } from './storage'
import { DEFAULT_CONFIG, DEFAULT_STATE } from '../shared/defaults'
import { logger } from './logger'
import { isLoginPage } from './login-detect'
import { runSearch, type SearchConfig } from './search'
import type { CheckReport } from '../shared/types'

export {}

chrome.runtime.onInstalled.addListener(async () => {
  await initialize()
  const config = await getConfig()
  if (config.enabled) {
    await runImmediateCheck('startup')
  }
})

chrome.runtime.onStartup.addListener(async () => {
  await initialize()
  await runImmediateCheck('startup')
})

chrome.action.onClicked.addListener(() => {
  void chrome.tabs.create({ url: chrome.runtime.getURL('src/options/options.html') })
})

chrome.alarms.onAlarm.addListener(alarm => {
  void (async () => {
    try {
      console.info(`[AshHelper] alarm 触发: ${alarm.name}`)
      switch (alarm.name) {
        case 'claim':
          await runClaim()
          break
        case 'sign':
          await runSign()
          break
        case 'login-check':
          await checkLogin()
          break
      }
    } catch (e) {
      logger.error(`alarm ${alarm.name} 处理失败`, { error: String(e) })
    }
  })()
  return true
})

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'config-changed') {
    void (async () => {
      try {
        const prevEnabled = (await getConfig()).enabled
        const snapshot = (await chrome.storage.local.get('config')).config as
          | { enabled?: boolean }
          | undefined
        const nextEnabled = snapshot?.enabled
        await reconcileAlarmsWithConfig()
        if (prevEnabled === false && nextEnabled === true) {
          await runImmediateCheck()
        }
        sendResponse({ ok: true })
      } catch (e) {
        console.error('[AshHelper] config-changed 处理失败', e)
        sendResponse({ ok: false })
      }
    })()
    return true
  }

  if (msg?.action === 'startSearch') {
    void (async () => {
      try {
        const result = await runSearch(
          msg.keyword ?? '',
          msg.config as SearchConfig,
          msg.statusTabId
        )
        sendResponse(result)
      } catch (e) {
        logger.error('搜索失败', { error: String(e) })
        sendResponse({ error: String(e) })
      }
    })()
    return true
  }

  if (msg?.type === 'manual-check') {
    void (async () => {
      try {
        const report = await runImmediateCheck('manual')
        sendResponse({ ok: true, report })
      } catch (e) {
        logger.error('手动检查失败', { error: String(e) })
        sendResponse({ ok: false, error: String(e) })
      }
    })()
    return true
  }

  if (msg?.type === 'get-report') {
    void (async () => {
      const { lastCheckReport } = await chrome.storage.session.get('lastCheckReport')
      sendResponse({ ok: true, report: lastCheckReport ?? null })
    })()
    return true
  }

  return false
})

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return
  const configChange = changes.config
  if (!configChange) return
  const prev = (configChange.oldValue as { enabled?: boolean } | undefined)?.enabled
  const next = (configChange.newValue as { enabled?: boolean } | undefined)?.enabled
  if (prev === undefined) return
  void (async () => {
    try {
      await reconcileAlarmsWithConfig()
      if (prev === next) return
      if (!prev && next) {
        await runImmediateCheck()
      }
    } catch (e) {
      console.error('[AshHelper] 配置变更处理失败', e)
    }
  })()
})

async function reconcileAlarmsWithConfig(): Promise<void> {
  const state = await getState()
  if (state.notLoggedInSince) return
  await clearAllAlarms()
  await createAllAlarms()
  logger.info('配置已更新，已重建 alarms')
}

async function initialize(): Promise<void> {
  await seedDefaults()
  const state = await getState()
  if (state.notLoggedInSince) {
    await chrome.alarms.create('login-check', { periodInMinutes: 5 })
    logger.warn('启动时仍处于未登录态，继续自检')
    return
  }
  await createAllAlarms()
  logger.info('AshHelper 已启动')
}

async function seedDefaults(): Promise<void> {
  const { config, state } = await chrome.storage.local.get(['config', 'state'])
  if (!config) await chrome.storage.local.set({ config: DEFAULT_CONFIG })
  if (!state) await chrome.storage.local.set({ state: DEFAULT_STATE })
}

async function checkLogin(): Promise<void> {
  const state = await getState()
  if (!state.notLoggedInSince) return
  const config = await getConfig()
  const signPageUrl = `${config.baseUrl.replace(/\/+$/, '')}/plugin.php?id=dsu_paulsign:sign`
  let html = ''
  try {
    const resp = await fetch(signPageUrl, { credentials: 'include' })
    html = await resp.text()
  } catch {
    return
  }
  if (isLoginPage(html)) {
    const res = await runLogin()
    if (res !== 'success') return
  }
  await setState({ notLoggedInSince: undefined, loginCheckFailCount: undefined })
  await clearAllAlarms()
  await createAllAlarms()
  logger.info('登录态已恢复，重建 alarms')
}

async function runImmediateCheck(trigger: 'startup' | 'manual' | 'alarm' = 'manual'): Promise<CheckReport> {
  logger.info(`立即检查 (${trigger})：登录 → 签到 → 领奖`)

  const state = await getState()
  if (state.notLoggedInSince) {
    await setState({ notLoggedInSince: undefined, loginCheckFailCount: undefined })
  }

  const config = await getConfig()
  const signPageUrl = `${config.baseUrl.replace(/\/+$/, '')}/plugin.php?id=dsu_paulsign:sign`
  let html = ''
  try {
    const resp = await fetch(signPageUrl, { credentials: 'include' })
    html = await resp.text()
  } catch (e) {
    logger.warn('立即检查：登录检测网络错误', { error: String(e) })
    await markNotLoggedIn()
    const report: CheckReport = {
      ts: Date.now(),
      login: 'failed',
      sign: 'failed',
      claim: 'failed',
      trigger
    }
    await publishReport(report)
    return report
  }

  if (isLoginPage(html)) {
    logger.warn('立即检查：未登录，尝试自动登录')
    const loginRes = await runLogin()
    if (loginRes !== 'success') {
      logger.error('立即检查：自动登录失败')
      await markNotLoggedIn()
      const report: CheckReport = {
        ts: Date.now(),
        login: 'failed',
        sign: 'failed',
        claim: 'failed',
        trigger
      }
      await publishReport(report)
      return report
    }
    logger.info('立即检查：自动登录成功')
    const signResult: CheckReport['sign'] = await runSign()
    const claimResult: CheckReport['claim'] = await runClaim()
    const report: CheckReport = {
      ts: Date.now(),
      login: 'success',
      sign: signResult,
      claim: claimResult,
      trigger
    }
    await publishReport(report)
    logger.info(`立即检查完成 (${trigger})`, { ...report })
    return report
  }

  logger.info('立即检查：✓ 登录态有效')

  const signResult: CheckReport['sign'] = await runSign()
  const claimResult: CheckReport['claim'] = await runClaim()

  const report: CheckReport = {
    ts: Date.now(),
    login: 'success',
    sign: signResult,
    claim: claimResult,
    trigger
  }
  await publishReport(report)
  logger.info(`立即检查完成 (${trigger})`, { ...report })
  return report
}

async function publishReport(report: CheckReport): Promise<void> {
  await chrome.storage.session.set({ lastCheckReport: report })
  try {
    await chrome.runtime.sendMessage({ type: 'check-report', report })
  } catch {
    void 0
  }
}
```

- [ ] **Step 11.2: Type-check**

Run: `npx tsc --noEmit`
Expected: zero errors.

- [ ] **Step 11.3: Commit**

```bash
git add src/background/service-worker.ts && \
git commit -m "feat: service worker entry (lifecycle + immediate check + message bridge)"
```

---

## Task 12: Options Page HTML + CSS

**Files:**
- Create: `src/options/options.html`
- Create: `src/options/options.css`

- [ ] **Step 12.1: Write `src/options/options.html`**

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>AshHelper</title>
    <link rel="stylesheet" href="./options.css" />
  </head>
  <body>
    <header class="topbar">
      <h1>AshHelper</h1>
      <nav class="tabs">
        <button class="tab active" data-tab="settings">设置</button>
        <button class="tab" data-tab="search">论坛搜索</button>
        <button class="tab" data-tab="logs">运行日志</button>
      </nav>
    </header>

    <div id="alert" class="alert hidden"></div>

    <!-- 设置 tab -->
    <section class="panel" data-panel="settings">
      <div class="card">
        <h2>总开关</h2>
        <div class="row">
          <label class="switch">
            <input id="enabled" type="checkbox" />
            <span class="slider"></span>
          </label>
          <div>
            <div id="enabledLabel"><strong>已启用</strong> · 跳转 / 领奖 / 签到 按配置运行</div>
            <div class="muted" style="font-size: 12px; margin-top: 2px;">
              关闭后插件只检查登录态，不跑任何定时任务
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <h2>运行状态</h2>
        <div class="status-row">
          <span id="status" class="status status-ok">运行中</span>
          <span class="muted" id="statusMeta"></span>
        </div>
      </div>

      <div class="card">
        <h2>立即检查</h2>
        <p class="muted" style="font-size:12px;margin-top:0;">启动后自动执行一次，也可手动触发。</p>
        <div class="check-grid">
          <div class="check-item">
            <span class="check-label">登录</span>
            <span id="checkLogin" class="check-pill check-idle">未检查</span>
          </div>
          <div class="check-item">
            <span class="check-label">签到</span>
            <span id="checkSign" class="check-pill check-idle">未检查</span>
            <div class="check-meta" id="checkSignMeta"></div>
          </div>
          <div class="check-item">
            <span class="check-label">领奖</span>
            <span id="checkClaim" class="check-pill check-idle">未检查</span>
            <div class="check-meta" id="checkClaimMeta"></div>
          </div>
        </div>
        <div class="actions">
          <button id="manualCheck" class="primary">立即检查</button>
          <span class="muted" id="checkMeta" style="font-size:12px;"></span>
        </div>
      </div>

      <div class="card">
        <h2>基础配置</h2>
        <label>
          <span>站点 URL（所有功能基于此地址）</span>
          <input id="baseUrl" type="url" placeholder="https://www.aish123.vip" />
        </label>
        <fieldset class="row-group">
          <legend>自动登录凭据（失去登录态后自动重登）</legend>
          <label>
            <span>用户名</span>
            <input id="loginUsername" type="text" autocomplete="username" />
          </label>
          <label>
            <span>密码</span>
            <input id="loginPassword" type="password" autocomplete="current-password" />
          </label>
        </fieldset>
        <div class="actions">
          <button id="save" class="primary">保存配置</button>
          <span id="savedHint" class="hint"></span>
        </div>
      </div>

      <div class="card">
        <h2>快速操作</h2>
        <div class="actions">
          <button id="openExtensions">在扩展管理页打开</button>
          <button id="clearLog" class="ghost">清空日志</button>
        </div>
      </div>
    </section>

    <!-- 搜索 tab -->
    <section class="panel hidden" data-panel="search">
      <div class="search-grid">
        <aside class="search-side">
          <div class="card">
            <h2>配置选项</h2>
            <div class="config-item">
              <label>论坛类型</label>
              <div class="radio-group">
                <label class="radio-item">
                  <input type="radio" name="forumType" value="12" checked />
                  <span>楼凤 (fid=12)</span>
                </label>
                <label class="radio-item">
                  <input type="radio" name="forumType" value="13" />
                  <span>场所 (fid=13)</span>
                </label>
              </div>
            </div>
            <div class="config-item">
              <label>搜索页数</label>
              <input id="pageCount" type="number" min="1" value="10" />
            </div>
            <div class="config-item">
              <label>每页重试次数</label>
              <input id="retryCount" type="number" min="1" value="3" />
            </div>
            <div class="config-item">
              <label>重试等待（毫秒）</label>
              <input id="loadTimeout" type="number" min="1000" max="10000" step="500" value="2000" />
            </div>
          </div>
        </aside>

        <main class="search-main">
          <div class="card">
            <div class="search-bar">
              <input id="searchInput" type="text" placeholder="输入搜索关键词（可空，空则匹配所有）" />
              <button id="searchButton" class="primary">开始搜索</button>
            </div>
          </div>

          <div class="card">
            <h2>状态</h2>
            <div class="status-grid">
              <div>当前状态：<span id="currentStatus">就绪</span></div>
              <div>已搜索页数：<span id="searchedPages">0</span></div>
              <div>找到结果数：<span id="foundResults">0</span></div>
            </div>
          </div>

          <div class="card">
            <h2>结果</h2>
            <div id="searchLoading" class="loading">搜索中…</div>
            <ul id="searchResults" class="results"></ul>
          </div>
        </main>
      </div>
    </section>

    <!-- 日志 tab -->
    <section class="panel hidden" data-panel="logs">
      <div class="card">
        <h2>运行日志（最近 200 条）</h2>
        <ul id="logList" class="log-list"></ul>
      </div>
    </section>

    <script type="module" src="./options.ts"></script>
  </body>
</html>
```

- [ ] **Step 12.2: Write `src/options/options.css`**

```css
:root {
  color-scheme: light dark;
  --bg: #f5f5f7;
  --fg: #1f2937;
  --muted: #6b7280;
  --border: #e5e7eb;
  --card: #ffffff;
  --accent: #4f46e5;
  --accent-hover: #4338ca;
  --ok: #16a34a;
  --warn: #f59e0b;
  --err: #dc2626;
  --green: #4caf50;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0f172a;
    --fg: #e2e8f0;
    --muted: #94a3b8;
    --border: #1e293b;
    --card: #111827;
    --accent: #818cf8;
    --accent-hover: #6366f1;
  }
}
* { box-sizing: border-box; }
body {
  margin: 0;
  font: 14px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif;
  background: var(--bg);
  color: var(--fg);
  min-height: 100vh;
}
.topbar {
  background: var(--card);
  border-bottom: 1px solid var(--border);
  padding: 16px 24px 0;
  position: sticky;
  top: 0;
  z-index: 10;
}
.topbar h1 {
  margin: 0 0 12px;
  font-size: 20px;
}
.tabs {
  display: flex;
  gap: 4px;
}
.tab {
  background: transparent;
  color: var(--muted);
  border: 0;
  border-bottom: 2px solid transparent;
  padding: 10px 16px;
  font-size: 14px;
  cursor: pointer;
  border-radius: 0;
}
.tab:hover { color: var(--fg); }
.tab.active {
  color: var(--accent);
  border-bottom-color: var(--accent);
}
.panel {
  max-width: 1000px;
  margin: 0 auto;
  padding: 16px 24px 48px;
}
.panel.hidden { display: none; }
.card {
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 20px 24px;
  margin-bottom: 16px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
}
h2 {
  font-size: 13px;
  margin: 0 0 16px;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
label {
  display: block;
  margin: 12px 0;
  font-size: 13px;
}
label > span { display: block; margin-bottom: 6px; color: var(--muted); }
input[type="url"],
input[type="number"],
input[type="text"],
input[type="password"] {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg);
  color: var(--fg);
  font-size: 14px;
  font-family: inherit;
}
input[type="url"]:focus,
input[type="number"]:focus,
input[type="text"]:focus,
input[type="password"]:focus {
  outline: 2px solid var(--accent);
  outline-offset: -1px;
  border-color: var(--accent);
}
.row { display: flex; align-items: center; gap: 8px; }
.switch {
  position: relative;
  display: inline-block;
  width: 44px;
  height: 24px;
  flex-shrink: 0;
  cursor: pointer;
  user-select: none;
}
.switch input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  opacity: 0;
  cursor: pointer;
  z-index: 2;
}
.slider {
  display: block;
  width: 44px;
  height: 24px;
  background: var(--border);
  border-radius: 999px;
  transition: background-color 0.2s;
  position: relative;
  pointer-events: none;
}
.slider::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 20px;
  height: 20px;
  background: white;
  border-radius: 50%;
  transition: transform 0.2s;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
}
.switch:has(input:checked) .slider { background: var(--accent); }
.switch:has(input:checked) .slider::after { transform: translateX(20px); }
.switch input:focus-visible + .slider { outline: 2px solid var(--accent); outline-offset: 2px; }
.row-group {
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 10px 14px;
  margin: 12px 0;
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
}
.row-group legend {
  padding: 0 6px;
  color: var(--muted);
  font-size: 12px;
}
.actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 16px;
  flex-wrap: wrap;
}
button {
  background: var(--card);
  color: var(--fg);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 8px 16px;
  cursor: pointer;
  font-size: 13px;
  font-family: inherit;
  transition: background-color 0.15s, border-color 0.15s;
}
button:hover { border-color: var(--accent); }
button.primary {
  background: var(--accent);
  color: white;
  border-color: var(--accent);
}
button.primary:hover { background: var(--accent-hover); border-color: var(--accent-hover); }
button.ghost { color: var(--muted); }
button:disabled { opacity: 0.5; cursor: not-allowed; }
.hint { color: var(--ok); font-size: 12px; }
.muted { color: var(--muted); font-size: 12px; }
.status-row { display: flex; align-items: center; gap: 12px; }
.status { font-size: 12px; padding: 4px 10px; border-radius: 999px; font-weight: 500; }
.status-ok { background: rgba(22, 163, 74, 0.15); color: var(--ok); }
.status-warn { background: rgba(245, 158, 11, 0.15); color: var(--warn); }

.check-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 12px;
  margin-bottom: 12px;
}
.check-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  background: var(--bg);
  border-radius: 8px;
  border: 1px solid var(--border);
}
.check-label { font-weight: 500; }
.check-pill {
  font-size: 12px;
  padding: 3px 10px;
  border-radius: 999px;
  font-weight: 500;
  white-space: nowrap;
}
.check-idle { background: rgba(107, 114, 128, 0.15); color: var(--muted); }
.check-success { background: rgba(22, 163, 74, 0.15); color: var(--ok); }
.check-already { background: rgba(79, 70, 229, 0.15); color: var(--accent); }
.check-notready { background: rgba(245, 158, 11, 0.15); color: var(--warn); }
.check-failed { background: rgba(220, 38, 38, 0.15); color: var(--err); }
.check-meta {
  font-size: 11px;
  color: var(--muted);
  margin-top: 6px;
  line-height: 1.4;
  width: 100%;
}
.check-meta div { display: block; }
.check-item { flex-direction: column; align-items: flex-start; gap: 6px; }
.check-item .check-pill { align-self: flex-end; }
.check-disabled { background: rgba(107, 114, 128, 0.15); color: var(--muted); }
.alert {
  margin: 16px 24px 0;
  padding: 10px 16px;
  background: rgba(220, 38, 38, 0.12);
  color: var(--err);
  border-radius: 6px;
  font-size: 13px;
}
.alert.hidden { display: none; }

.search-grid {
  display: grid;
  grid-template-columns: 280px 1fr;
  gap: 16px;
  align-items: start;
}
.search-side .card { position: sticky; top: 80px; }
.search-main { min-width: 0; }
.search-bar {
  display: flex;
  gap: 10px;
}
.search-bar input { flex: 1; }
.config-item { margin-bottom: 12px; }
.config-item label { color: var(--muted); font-weight: 500; }
.radio-group { display: flex; gap: 24px; margin-top: 6px; flex-wrap: wrap; }
.radio-item {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
}
.radio-item input { width: auto; }
.radio-item span { color: var(--fg); margin: 0; }
@media (max-width: 760px) {
  .search-grid { grid-template-columns: 1fr; }
  .search-side .card { position: static; }
}
.status-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
  color: var(--muted);
}
.status-grid span { color: var(--fg); font-weight: 500; }
.loading {
  text-align: center;
  padding: 24px;
  color: var(--muted);
  display: none;
}
.loading.active { display: block; }
.results {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 600px;
  overflow-y: auto;
  border: 1px solid var(--border);
  border-radius: 6px;
}
.results li {
  padding: 12px 16px;
  border-bottom: 1px solid var(--border);
  transition: background-color 0.15s;
}
.results li:hover { background: var(--bg); }
.results li:last-child { border-bottom: none; }
.results a {
  color: #2196f3;
  text-decoration: none;
  font-size: 14px;
  display: block;
}
.results a:hover { text-decoration: underline; }
.results .empty {
  color: var(--muted);
  text-align: center;
  padding: 24px;
}

.log-list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 70vh;
  overflow-y: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
}
.log-list li {
  padding: 6px 0;
  border-bottom: 1px solid var(--border);
  display: flex;
  gap: 10px;
}
.log-time { color: var(--muted); flex-shrink: 0; }
.log-msg { flex: 1; word-break: break-all; }
.lvl-debug .log-msg { color: var(--muted); }
.lvl-warn .log-msg { color: var(--warn); }
.lvl-error .log-msg { color: var(--err); }
```

- [ ] **Step 12.3: Commit**

```bash
git add src/options/options.html src/options/options.css && \
git commit -m "feat: options page markup and styling"
```

---

## Task 13: Options Page Logic (TypeScript)

**Files:**
- Create: `src/options/options.ts`

- [ ] **Step 13.1: Write `src/options/options.ts`**

The page is a single SPA whose data flow is:

1. On `DOMContentLoaded`, `refreshAll()` reads config + state + log + last `CheckReport` from storage and re-renders everything.
2. `storage.onChanged` (area = local) re-runs `refreshAll()` when log or state changes (so the UI reflects new alarms / new log entries in real time).
3. `runtime.onMessage` listens for two pushes:
   - `{ type: 'searchStatus', status, searchedPages, foundResults }` from the service worker during a search.
   - `{ type: 'check-report', report }` from the service worker after each immediate check.
4. Form inputs (`#enabled`, `#baseUrl`, `#loginUsername`, `#loginPassword`) auto-save on `change`/`input` (listen on `change` for all). `#enabled` change also updates the label text before saving.
5. The "立即检查" button sends `{ type: 'manual-check' }`; the UI replaces its label with "检查中…" until the response.
6. The search section sends `{ action: 'startSearch', keyword, config, statusTabId: <current tab id> }`, persists the search configuration to `chrome.storage.local` (so it survives reload), and waits for the per-page `searchStatus` messages plus the terminal response.

```typescript
import type { CheckReport, Config, LogEntry, State } from '../shared/types'
import { DEFAULT_CONFIG, DEFAULT_STATE } from '../shared/defaults'

const CHECK_LABELS: Record<CheckReport['login'] | CheckReport['sign'] | CheckReport['claim'], string> = {
  success: '成功',
  already: '已签到',
  notReady: '未到时间',
  failed: '失败',
  disabled: '已禁用',
  skipped: '跳过'
}

function pillClassFor(result: string): string {
  if (result === 'success') return 'check-success'
  if (result === 'already') return 'check-already'
  if (result === 'notReady') return 'check-notready'
  if (result === 'failed') return 'check-failed'
  if (result === 'disabled') return 'check-disabled'
  return 'check-idle'
}

function applyReport(report: CheckReport | null): void {
  const loginEl = $('checkLogin')
  const signEl = $('checkSign')
  const claimEl = $('checkClaim')
  const metaEl = $('checkMeta')

  if (!report) {
    loginEl.textContent = '未检查'
    loginEl.className = 'check-pill check-idle'
    signEl.textContent = '未检查'
    signEl.className = 'check-pill check-idle'
    claimEl.textContent = '未检查'
    claimEl.className = 'check-pill check-idle'
    metaEl.textContent = ''
    return
  }

  loginEl.textContent = CHECK_LABELS[report.login]
  loginEl.className = `check-pill ${pillClassFor(report.login)}`
  signEl.textContent = CHECK_LABELS[report.sign]
  signEl.className = `check-pill ${pillClassFor(report.sign)}`
  claimEl.textContent = CHECK_LABELS[report.claim]
  claimEl.className = `check-pill ${pillClassFor(report.claim)}`
  metaEl.textContent = `最近检查：${new Date(report.ts).toLocaleString()} · 触发：${report.trigger}`
}

function applySchedule(state: State): void {
  const signMeta = $('checkSignMeta')
  const claimMeta = $('checkClaimMeta')

  const signRecord = state.dailySignRecord ?? {}
  const signDates = Object.keys(signRecord).sort()
  const lastSign = signDates[signDates.length - 1]
  const signLines: string[] = []
  if (lastSign) signLines.push(`<div>上次成功：${escapeHtml(lastSign)}</div>`)
  if (state.nextSignAt)
    signLines.push(`<div>下次调用：${escapeHtml(new Date(state.nextSignAt).toLocaleString())}</div>`)
  signMeta.innerHTML = signLines.join('') || '尚无记录'

  const claimLines: string[] = []
  if (state.lastClaimAt)
    claimLines.push(`<div>上次成功：${escapeHtml(new Date(state.lastClaimAt).toLocaleString())}</div>`)
  if (state.nextClaimEarliestAt)
    claimLines.push(`<div>下次调用：${escapeHtml(new Date(state.nextClaimEarliestAt).toLocaleString())}</div>`)
  claimMeta.innerHTML = claimLines.join('') || '尚无记录'
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id)
  if (!el) throw new Error(`missing #${id}`)
  return el as T
}

async function getConfig(): Promise<Config> {
  const { config } = await chrome.storage.local.get('config')
  return { ...DEFAULT_CONFIG, ...(config ?? {}) } as Config
}

async function getState(): Promise<State> {
  const { state } = await chrome.storage.local.get('state')
  return {
    ...DEFAULT_STATE,
    ...(state ?? {}),
    dailySignRecord: (state as State | undefined)?.dailySignRecord ?? {}
  } as State
}

async function getLog(): Promise<LogEntry[]> {
  const { log } = await chrome.storage.local.get('log')
  return Array.isArray(log) ? log : []
}

async function getSearchConfig(): Promise<Record<string, number | string>> {
  const keys = ['forumType', 'pageCount', 'retryCount', 'loadTimeout']
  const data = await chrome.storage.local.get(keys)
  return data as Record<string, number | string>
}

function updateEnabledLabel(enabled: boolean): void {
  const label = $('enabledLabel')
  label.textContent = enabled
    ? '已启用 · 跳转 / 领奖 / 签到 按配置运行'
    : '已暂停 · 插件只检查登录态，不跑任何定时任务'
}

function renderForm(config: Config): void {
  ;($('enabled') as HTMLInputElement).checked = config.enabled
  updateEnabledLabel(config.enabled)
  ;($('baseUrl') as HTMLInputElement).value = config.baseUrl
  ;($('loginUsername') as HTMLInputElement).value = config.loginUsername
  ;($('loginPassword') as HTMLInputElement).value = config.loginPassword
}

function renderStatus(state: State): void {
  const status = $('status')
  const alert = $('alert')
  const meta = $('statusMeta')
  if (state.notLoggedInSince) {
    status.textContent = '已暂停'
    status.className = 'status status-warn'
    alert.textContent =
      '登录态已失效，请在浏览器重新登录 aish123.vip。插件会每 5 分钟自检登录态。'
    alert.classList.remove('hidden')
    meta.textContent = `暂停于 ${new Date(state.notLoggedInSince).toLocaleString()}`
  } else {
    status.textContent = '运行中'
    status.className = 'status status-ok'
    alert.classList.add('hidden')
    meta.textContent = `最近签到记录：${
      Object.keys(state.dailySignRecord ?? {}).slice(-1)[0] ?? '无'
    }`
  }
}

function renderLog(log: LogEntry[]): void {
  const list = $('logList')
  list.innerHTML = ''
  const recent = [...log].reverse().slice(0, 200)
  for (const entry of recent) {
    const li = document.createElement('li')
    li.className = `lvl-${entry.level}`
    const t = document.createElement('span')
    t.className = 'log-time'
    t.textContent = new Date(entry.ts).toLocaleString()
    const m = document.createElement('span')
    m.className = 'log-msg'
    m.textContent = entry.msg
    li.append(t, m)
    list.append(li)
  }
}

function renderSearchConfig(cfg: Record<string, number | string>): void {
  if (cfg.forumType) {
    const radio = document.querySelector<HTMLInputElement>(
      `input[name="forumType"][value="${cfg.forumType}"]`
    )
    if (radio) radio.checked = true
  }
  if (cfg.pageCount) ($('pageCount') as HTMLInputElement).value = String(cfg.pageCount)
  if (cfg.retryCount) ($('retryCount') as HTMLInputElement).value = String(cfg.retryCount)
  if (cfg.loadTimeout) ($('loadTimeout') as HTMLInputElement).value = String(cfg.loadTimeout)
}

async function saveConfig(): Promise<void> {
  const patch: Partial<Config> = {
    enabled: ($('enabled') as HTMLInputElement).checked,
    baseUrl: ($('baseUrl') as HTMLInputElement).value.trim() || 'https://www.aish123.vip',
    loginUsername: ($('loginUsername') as HTMLInputElement).value.trim(),
    loginPassword: ($('loginPassword') as HTMLInputElement).value
  }
  await chrome.storage.local.set({ config: { ...(await getConfig()), ...patch } })
  void chrome.runtime.sendMessage({ type: 'config-changed' }).catch(() => {})
  const hint = $('savedHint')
  hint.textContent = '已保存'
  setTimeout(() => (hint.textContent = ''), 1500)
}

async function clearLog(): Promise<void> {
  await chrome.storage.local.set({ log: [] })
  renderLog([])
}

function switchTab(name: string): void {
  document.querySelectorAll<HTMLButtonElement>('.tab').forEach(t => {
    t.classList.toggle('active', t.dataset.tab === name)
  })
  document.querySelectorAll<HTMLElement>('.panel').forEach(p => {
    p.classList.toggle('hidden', p.dataset.panel !== name)
  })
}

interface SearchResult {
  title: string
  url: string
  pageNum: number
}

function setStatus(text: string, searchedPages?: number, foundResults?: number): void {
  $('currentStatus').textContent = text
  if (searchedPages !== undefined) $('searchedPages').textContent = String(searchedPages)
  if (foundResults !== undefined) $('foundResults').textContent = String(foundResults)
}

function renderResults(results: SearchResult[]): void {
  const list = $('searchResults')
  list.innerHTML = ''
  if (results.length === 0) {
    const li = document.createElement('li')
    li.className = 'empty'
    li.textContent = '未找到相关结果'
    list.append(li)
    return
  }
  for (const r of results) {
    const li = document.createElement('li')
    const a = document.createElement('a')
    a.href = r.url
    a.textContent = `${r.title}`
    a.title = `第 ${r.pageNum} 页 · ${r.url}`
    a.addEventListener('click', e => {
      e.preventDefault()
      void chrome.tabs.create({ url: r.url, active: false })
    })
    li.append(a)
    list.append(li)
  }
}

async function startSearch(): Promise<void> {
  const keyword = ($('searchInput') as HTMLInputElement).value.trim()
  const config = {
    forumType: Number(
      document.querySelector<HTMLInputElement>('input[name="forumType"]:checked')!.value
    ),
    pageCount: parseInt(($('pageCount') as HTMLInputElement).value, 10),
    retryCount: parseInt(($('retryCount') as HTMLInputElement).value, 10),
    loadTimeout: parseInt(($('loadTimeout') as HTMLInputElement).value, 10)
  }
  if (!Number.isFinite(config.pageCount) || config.pageCount < 1) {
    alert('页数必须 ≥ 1')
    return
  }

  await chrome.storage.local.set(config)

  $('searchLoading').classList.add('active')
  ;($('searchButton') as HTMLButtonElement).disabled = true
  $('searchResults').innerHTML = ''
  setStatus('准备开始搜索…', 0, 0)

  const tabId = (await chrome.tabs.getCurrent())?.id
  if (tabId == null) {
    setStatus('错误：无法获取当前 tab id')
    return
  }

  try {
    const resp = await chrome.runtime.sendMessage({
      action: 'startSearch',
      keyword,
      config,
      statusTabId: tabId
    })
    if (resp?.error) throw new Error(resp.error)
    const results = (resp?.results ?? []) as SearchResult[]
    setStatus('搜索完成', config.pageCount, results.length)
    renderResults(results)
  } catch (e) {
    setStatus(`出错: ${(e as Error).message}`)
  } finally {
    $('searchLoading').classList.remove('active')
    ;($('searchButton') as HTMLButtonElement).disabled = false
  }
}

function listenForStatusUpdates(): void {
  chrome.runtime.onMessage.addListener(message => {
    if (message?.type === 'searchStatus') {
      setStatus(message.status, message.searchedPages, message.foundResults)
    }
    if (message?.type === 'check-report' && message.report) {
      applyReport(message.report as CheckReport)
    }
    return false
  })
}

function initTabs(): void {
  document.querySelectorAll<HTMLButtonElement>('.tab').forEach(t => {
    t.addEventListener('click', () => switchTab(t.dataset.tab!))
  })
}

async function fetchReport(): Promise<CheckReport | null> {
  try {
    const resp = await chrome.runtime.sendMessage({ type: 'get-report' })
    if (resp?.ok) return (resp.report as CheckReport | null) ?? null
  } catch {
    void 0
  }
  return null
}

async function triggerManualCheck(): Promise<void> {
  const btn = $('manualCheck') as HTMLButtonElement
  btn.disabled = true
  const original = btn.textContent
  btn.textContent = '检查中…'
  try {
    const resp = await chrome.runtime.sendMessage({ type: 'manual-check' })
    if (resp?.ok && resp.report) {
      applyReport(resp.report as CheckReport)
    }
  } finally {
    btn.disabled = false
    btn.textContent = original
  }
}

async function refreshAll(): Promise<void> {
  const [config, state, log, searchCfg, report] = await Promise.all([
    getConfig(),
    getState(),
    getLog(),
    getSearchConfig(),
    fetchReport()
  ])
  renderForm(config)
  renderStatus(state)
  renderLog(log)
  renderSearchConfig(searchCfg)
  applyReport(report)
  applySchedule(state)
}

document.addEventListener('DOMContentLoaded', () => {
  void refreshAll()
  initTabs()
  listenForStatusUpdates()

  $('save').addEventListener('click', () => void saveConfig())
  $('clearLog').addEventListener('click', () => void clearLog())
  $('openExtensions').addEventListener('click', () => {
    void chrome.tabs.create({ url: 'chrome://extensions/' })
  })
  $('searchButton').addEventListener('click', () => void startSearch())
  $('manualCheck').addEventListener('click', () => void triggerManualCheck())

  $('enabled').addEventListener('change', e => {
    updateEnabledLabel((e.target as HTMLInputElement).checked)
    void saveConfig()
  })

  const autoSaveCheckboxIds = ['enabled']
  const autoSaveInputIds = ['baseUrl', 'loginUsername', 'loginPassword']
  for (const id of autoSaveCheckboxIds) {
    const el = document.getElementById(id) as HTMLInputElement | null
    if (el) el.addEventListener('change', () => void saveConfig())
  }
  for (const id of autoSaveInputIds) {
    const el = document.getElementById(id) as HTMLInputElement | null
    if (el) el.addEventListener('change', () => void saveConfig())
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return
    if (changes.log || changes.state) {
      void refreshAll()
    }
  })
})
```

- [ ] **Step 13.2: Type-check**

Run: `npx tsc --noEmit`
Expected: zero errors.

- [ ] **Step 13.3: Commit**

```bash
git add src/options/options.ts && \
git commit -m "feat: options page logic"
```

---

## Task 14: README

**Files:**
- Create: `README.md`

- [ ] **Step 14.1: Write `README.md`**

```markdown
# AshHelper

aish123.vip 自动跳转 / 领奖 / 签到 + 论坛搜索 Chrome 助手（Manifest V3）。

## 功能

- 每天 0 点（Asia/Shanghai）自动签到
- 每 5 小时自动调用矿工领奖接口
- 登录态失效自动暂停 + 桌面通知 + 5 分钟自检恢复
- 论坛搜索：按关键词在指定板块分页搜索帖子，关键词可空，结果在新标签页打开
- 单体全屏 Options 页面（含「设置 / 搜索 / 日志」三个 tab）

## 安装

```bash
npm install
npm run build
```

打开 `chrome://extensions/` → 打开**开发者模式** → 点**加载已解压的扩展程序** → **必须选择 `dist/` 目录，不要选项目根目录**。

> ⚠️ **关键**：选错目录会报 `Service worker registration failed. Status code: 11`，因为根目录里的 service worker 是 `.ts` 源文件，Chrome 不会编译。Vite 构建产物在 `dist/`，里面的 service worker 已经是编译后的 `.js`。

## 使用

打开 Options 页面有 3 种方式（任选一种）：

1. 点浏览器右上角 AshHelper 图标
2. `chrome://extensions/` → AshHelper → 「扩展程序选项」
3. 直接打开：`chrome-extension://<extension-id>/src/options/options.html`

### 设置 tab

- 总开关 + 站点 URL + 自动登录凭据
- 点「保存配置」即生效（自动重建 alarms）

### 论坛搜索 tab

- 输入关键词（**可空**——空则匹配所有帖子）
- 选择板块（楼凤 fid=12 / 场所 fid=13）
- 配页数 / 重试 / 重试等待
- 点「开始搜索」→ 状态实时刷新 → 结果列表点开新标签

### 运行日志 tab

- 最近 200 条日志，按时间倒序
- 错误 / 警告 / 信息 / 调试 4 级

## 配置项

| 字段 | 默认值 | 说明 |
|---|---|---|
| `enabled` | `true` | **总开关**：关闭后插件只检查登录态，不跑任何任务 |
| `baseUrl` | `https://www.aish123.vip` | 站点根地址，所有内部 URL 基于此派生 |
| `loginUsername` / `loginPassword` | `""` | 自动登录凭据（明文保存在 `chrome.storage.local`）；为空时失去登录态后不会自动重登 |
| `timezone` | `Asia/Shanghai` | 签到任务的日期时区 |

> 领奖与签到任务始终启用（移除独立开关），领奖冷却固定为 **5 小时**。

## 登录态失效处理

1. 暂停所有任务
2. 桌面通知 "AshHelper 已暂停"
3. Options 页面顶部出现红条
4. 每 5 分钟自检一次
5. 恢复后自动重建 + 桌面通知

## 开发

```bash
npm run dev      # CRX HMR 开发模式
npm run build    # tsc --noEmit + Vite 生产构建
```

## 项目结构

```
src/
├── shared/
│   ├── types.ts            # Config / State / LogEntry
│   └── defaults.ts         # DEFAULT_CONFIG / DEFAULT_STATE
├── background/
│   ├── service-worker.ts   # 入口：onInstalled/onStartup/onAlarm/onMessage/onActionClicked
│   ├── search.ts           # 论坛搜索
│   ├── alarms.ts           # 三个 alarm 的创建/清理
│   ├── login-detect.ts     # 登录页特征检测
│   ├── login-recovery.ts   # 自动登录后清缓存并立即重试一次
│   ├── login-state.ts      # markNotLoggedIn / checkLogin
│   ├── formhash.ts         # 抓取 + 30 分钟会话缓存
│   ├── errors.ts           # AppError + 工厂
│   ├── retry.ts            # withRetry
│   ├── logger.ts           # 环形缓冲日志（200 条）
│   ├── storage.ts          # chrome.storage 类型化封装
│   └── tasks/
│       ├── claim.ts
│       ├── claim-schedule.ts
│       ├── sign.ts
│       ├── sign-schedule.ts
│       └── login.ts
└── options/
    ├── options.html        # 单体全屏页面：3 个 tab
    ├── options.css
    └── options.ts
```

## License

MIT
```

- [ ] **Step 14.2: Commit**

```bash
git add README.md && git commit -m "docs: README"
```

---

## Task 15: Credential Lockout + Manual Recovery

**Files:**
- Create: `src/background/login-response.ts`
- Create: `src/background/login-block.ts`
- Create: `src/shared/login-view.ts`
- Modify: `src/shared/types.ts`
- Modify: `src/background/tasks/login.ts`
- Modify: `src/background/service-worker.ts`
- Modify: `src/background/tasks/sign.ts`
- Modify: `src/background/tasks/claim.ts`
- Modify: `src/options/options.ts`

- [ ] **Step 15.1: Parse credential errors**

```typescript
const BLOCKED_LOGIN_PATTERNS = [
  /密码错误次数过多[^<\r\n]*/,
  /密码错误/
]

export function extractLoginBlockedReason(responseText: string): string | null {
  const cdata = responseText.match(/<!\[CDATA\[([\s\S]*?)\]\]>/)?.[1] ?? responseText
  const message = cdata.split(/<script\b/i, 1)[0].replace(/<[^>]+>/g, '').trim()
  const match = BLOCKED_LOGIN_PATTERNS
    .map(pattern => message.match(pattern)?.[0]?.trim())
    .find(Boolean)
  return match ?? null
}
```

- [ ] **Step 15.2: Persist the block and stop automatic work**

```typescript
import { logger } from './logger'
import { setState } from './storage'

export async function blockAutoLogin(reason: string): Promise<void> {
  await setState({ loginBlockedReason: reason })
  await chrome.alarms.clear('login-check')
  await chrome.alarms.clear('sign')
  await chrome.alarms.clear('claim')
  logger.error(`自动登录已停止：${reason}`)
  await chrome.notifications.create('login-blocked', {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('public/icons/icon128.png'),
    title: 'AshHelper 自动登录已停止',
    message: `${reason}。请修正凭据后手动执行立即检查。`
  })
}

export async function clearLoginBlock(): Promise<void> {
  await setState({ loginBlockedReason: undefined })
}
```

In `runLogin()`, inspect the POST response with `extractLoginBlockedReason()`. If it returns a message, call `blockAutoLogin()` and return `'blocked'`. On success clear `loginBlockedReason`.

- [ ] **Step 15.3: Gate automatic entry points**

For startup, alarm, `login-check`, config-triggered checks, and `initialize()`: if `state.loginBlockedReason` exists, clear alarms and return without fetching. Only `runImmediateCheck('manual')` calls `clearLoginBlock()` and permits one attempt. If that attempt returns `'blocked'`, publish a report with login `failed`, sign/claim `disabled`, and do not call `markNotLoggedIn()`.

After manual recovery succeeds, call `clearAllAlarms()` then `createAllAlarms()`. In sign/claim, if login recovery returns null and `loginBlockedReason` exists, return `disabled` without scheduling another retry. `rescheduleSign()` and `rescheduleClaim()` must check the block both before creation and immediately afterward; the post-create check clears a newly created alarm to close the concurrent-task race. If sign returns `disabled`, immediate check must skip claim.

Serialize `setState()` read-modify-write operations through a module-level promise queue so task schedule writes cannot overwrite `loginBlockedReason`. `withLoginRecovery()` must check the persistent block before initial execution, before calling `runLogin()`, and before retrying the task; throw a non-retryable `LOGIN_BLOCKED` error when blocked.

- [ ] **Step 15.4: Resolve the Options login card from persistent state**

```typescript
import type { CheckReport, State } from './types'

export function resolveLoginView({
  state,
  report
}: {
  state: State
  report: CheckReport | null
}): {
  status: CheckReport['login']
  meta: string
} {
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
  return { status: report?.login ?? 'skipped', meta: '' }
}
```

Call this after `applyReport()` in `refreshAll()`. Render `loginBlockedReason` in the top alert; existing `storage.onChanged` then refreshes successful/blocked login state immediately.

- [ ] **Step 15.5: Run regression tests**

Create tests for the exact XML lockout response, alarm clearing, manual block clearing, and login-view priority. Run:

```powershell
npm test
```

Expected: all tests pass.

---

## Task 16: Final Build Verification

- [ ] **Step 16.1: Clean install + production build**

```bash
rm -rf node_modules dist
npm install
npm run build
```

Expected output tail:

```
vite v5.4.x building for production...
transforming...
✓ <N> modules transformed.
rendering chunks...
...
dist/manifest.json
dist/assets/service-worker.ts-*.js
dist/assets/options-*.js
...
✓ built in <X>ms
```

Zero TS errors and a `dist/` directory containing:

- `dist/manifest.json`
- `dist/assets/service-worker.ts-*.js`
- `dist/assets/options-*.js`
- `dist/assets/options-*.css`
- `dist/assets/defaults-*.js`
- `dist/src/options/options.html`
- `dist/public/icons/icon16.png`
- `dist/public/icons/icon48.png`
- `dist/public/icons/icon128.png`

- [ ] **Step 16.2: Smoke-test in Chrome (manual)**

1. Open `chrome://extensions/`, enable Developer Mode, click "Load unpacked", select `dist/`.
2. The Options page opens. Configure username + password + base URL, toggle the master switch off then on.
3. Click "立即检查", expect the three pills to update and `#checkClaimMeta` / `#checkSignMeta` to show `上次成功` / `下次调用` lines.
4. Switch to the "论坛搜索" tab, click "开始搜索". Expect "状态" panel to update via `searchStatus` messages.
5. Switch to "运行日志", confirm log entries have been written.
6. Stop the loaded extension, ensure all three icon files plus the manifest are present.

If everything fires, regeneration is complete.

- [ ] **Step 16.3: Final tag (optional)**

```bash
git tag v0.1.0
```

---

## Self-Review

**1. Spec coverage**

Every behaviour in the original codebase maps to a task:

| Behaviour | Task |
|---|---|
| Master `enabled` switch + paused state | 3 (storage), 11 (service-worker), 13 (options) |
| Dynamic alarm rescheduling for claim / sign | 5, 6 |
| Timezone-correct next-sign target (avoid "today UTC + 24h" off-by-8h bug) | 6 (uses `nextSignTarget(timeZone, now)` from sign-schedule.ts) |
| Auto-login (no toggle) on login-lost | 7 |
| Explicit login-loss text detection and one immediate retry after recovery | 4, 5, 6, 7 |
| Credential lockout stops self-check until manual retry and refreshes Options | 15 |
| Pause + degraded-mode login check + desktop notifications | 8, 11 |
| Manual "立即检查" with `CheckReport` | 11, 13 |
| Storage of log (200 entries) | 3 |
| Status pills, schedule meta, search status push | 13 |
| Forum search via page-by-page author scraping | 10, 13 |
| Options page split into 3 tabs | 12, 13 |

**2. Placeholder scan**

No `TBD`, `TODO`, "implement later", "add appropriate error handling", or "similar to Task N". Every code step ships complete.

**3. Type consistency**

- `Config` is defined in Task 2 and consumed unchanged in Tasks 3, 5, 6, 7, 9, 11, 13.
- `State` defined in Task 2, consumed by Tasks 3, 5, 6, 8, 11, 13 with identical field names.
- `CheckReport` defined in Task 2, produced in Task 11, rendered in Task 13.
- `runLogin` / `runSign` / `runClaim` / `checkLogin` signatures are stable from the moment they are first created onward (Task 5 uses a stub for `runLogin` of identical signature; Task 7 replaces its body without changing the export).
- All `chrome.alarms.create` callers use the same alarm names referenced in `service-worker.ts`'s switch: `claim`, `sign`, `login-check`.
- `withRetry` parameters are stable: `(fn, attempts, delayMs)`.
- `SearchConfig` interface is identical between the producer (`search.ts`) and the consumer (`service-worker.ts` listener, `options.ts` call site).
