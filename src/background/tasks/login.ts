import { getConfig, setState } from '../storage'
import { logger } from '../logger'
import { withRetry } from '../retry'
import { FetchError } from '../errors'
import { clearFormhashCache } from '../formhash'
import { isAuthenticatedPage } from '../login-detect'
import { blockAutoLogin } from '../login-block'
import { extractLoginBlockedReason } from '../login-response'

const FORM_HASH_REGEX = /name=["']formhash["']\s+value=["']([a-f0-9]{8})["']/i

export type LoginResult = 'success' | 'failed' | 'noCredentials' | 'blocked'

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

  const result = await withRetry<boolean | 'blocked'>(async () => {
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

    const responseText = await resp.text().catch(() => '')
    const blockedReason = extractLoginBlockedReason(responseText)
    if (blockedReason) {
      await blockAutoLogin(blockedReason)
      return 'blocked'
    }

    const verified = await verifyLoggedIn(verifyUrl)
    if (!verified) {
      logger.warn('login：POST 成功但仍处于未登录态（密码或 formhash 可能错）')
      return false
    }
    return true
  }, 2, 30_000)

  if (result === 'blocked') return 'blocked'

  if (result === true) {
    await clearFormhashCache()
    await setState({
      lastLoginAt: Date.now(),
      notLoggedInSince: undefined,
      loginCheckFailCount: undefined,
      loginBlockedReason: undefined
    })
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