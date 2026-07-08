const LOGIN_PATTERNS: RegExp[] = [
  /<form[^>]+name=["']login["']/i,
  /<input[^>]+name=["']loginfield["']/i,
  />登[ ]*录</,
  /action=["']\.?\/member\.php\?mod=logging&action=login["']/i
]

const FORM_HASH_REGEX = /name=["']formhash["']\s+value=["']([a-f0-9]{8})["']/i

export function isLoginPage(html: string): boolean {
  if (FORM_HASH_REGEX.test(html)) return false
  return LOGIN_PATTERNS.some(p => p.test(html))
}

export function extractFormhash(html: string): string | null {
  const m = html.match(FORM_HASH_REGEX)
  return m ? m[1] : null
}
