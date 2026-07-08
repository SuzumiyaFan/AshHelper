import { getConfig, setState } from '../storage'
import { logger } from '../logger'
import { withRetry } from '../retry'
import { FetchError } from '../errors'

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

    const verified = await verifyLoggedIn(homeUrl)
    if (!verified) {
      logger.warn('login：POST 成功但仍处于未登录态（密码或 formhash 可能错）')
      return false
    }
    return true
  }, 2, 30_000)

  if (result === true) {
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

async function verifyLoggedIn(homeUrl: string): Promise<boolean> {
  try {
    const resp = await fetch(homeUrl, {
      credentials: 'include',
      headers: { accept: 'text/html,*/*;q=0.8' }
    })
    const html = await resp.text()
    return !isLoginPageHtml(html)
  } catch {
    return false
  }
}

function isLoginPageHtml(html: string): boolean {
  return /<form[^>]+name=["']login["']/i.test(html) ||
    /<input[^>]+name=["']loginfield["']/i.test(html) ||
    /action=["']\.?\/member\.php\?mod=logging&action=login["']/i.test(html)
}