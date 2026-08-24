import type { CheckReport, Config, LogEntry, State } from '../shared/types'
import { DEFAULT_CONFIG, DEFAULT_STATE } from '../shared/defaults'
import { resolveLoginView } from '../shared/login-view'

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

function applyLoginView(state: State, report: CheckReport | null): void {
  const view = resolveLoginView({ state, report })
  const loginEl = $('checkLogin')

  loginEl.textContent = CHECK_LABELS[view.status]
  loginEl.className = `check-pill ${pillClassFor(view.status)}`
  if (view.meta) $('checkMeta').textContent = view.meta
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
  if (state.loginBlockedReason) {
    status.textContent = '自动登录已停止'
    status.className = 'status status-warn'
    alert.textContent = `${state.loginBlockedReason}。请修正凭据后手动执行“立即检查”。`
    alert.classList.remove('hidden')
    meta.textContent = '等待手动检查'
    return
  }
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

// ============ 搜索 ============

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
  const appConfig = await getConfig()
  const config = {
    baseUrl: appConfig.baseUrl,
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

  await chrome.storage.local.set({
    forumType: config.forumType,
    pageCount: config.pageCount,
    retryCount: config.retryCount,
    loadTimeout: config.loadTimeout
  })

  $('searchLoading').classList.add('active')
  ;($('searchButton') as HTMLButtonElement).disabled = true
  $('searchResults').innerHTML = ''
  setStatus('准备开始搜索…', 0, 0)

  // 用长连接：service worker 会通过 chrome.tabs.sendMessage 推 status 给我们
  // options 页就是当前 tab，sender.tab.id === 当前 tab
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
  applyLoginView(state, report)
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

  // settings 字段改动时如果用户离开页面，给出保存提示
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return
    if (changes.log || changes.state) {
      void refreshAll()
    }
  })
})
