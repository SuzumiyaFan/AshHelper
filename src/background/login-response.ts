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
