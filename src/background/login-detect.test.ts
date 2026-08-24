import { describe, expect, it } from 'vitest'
import { isAuthenticatedPage, isLoginPage } from './login-detect'

describe('isLoginPage', () => {
  it.each([
    '请先登录',
    '您需要先登录才能继续本操作',
    '抱歉，您尚未登录',
    '登录后才能继续操作'
  ])('识别明确未登录文案：%s', message => {
    expect(isLoginPage(`<root>${message}</root>`)).toBe(true)
  })

  it('识别无 formhash 的登录表单', () => {
    expect(isLoginPage('<form name="login"><input name="loginfield"></form>')).toBe(true)
  })

  it('不误判正常含 formhash 的签到页面', () => {
    expect(isLoginPage('<form><input name="formhash" value="1234abcd"></form>')).toBe(false)
  })

  it('有效 formhash 优先于页面中的隐藏未登录提示', () => {
    const html = '<input name="formhash" value="1234abcd"><script>请先登录</script>'

    expect(isLoginPage(html)).toBe(false)
  })
})

describe('isAuthenticatedPage', () => {
  it('只有有效 formhash 且不是登录页时才算已登录', () => {
    expect(isAuthenticatedPage('<input name="formhash" value="1234abcd">')).toBe(true)
  })

  it('没有登录表单但也没有 formhash 时不能判为已登录', () => {
    expect(isAuthenticatedPage('<html><body>论坛首页</body></html>')).toBe(false)
  })

  it('明确未登录响应不能判为已登录', () => {
    expect(isAuthenticatedPage('<root>您需要先登录才能继续本操作</root>')).toBe(false)
  })
})
