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