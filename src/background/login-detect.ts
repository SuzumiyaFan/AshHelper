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
