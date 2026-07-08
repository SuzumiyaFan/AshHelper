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