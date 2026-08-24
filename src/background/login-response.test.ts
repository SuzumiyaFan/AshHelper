import { describe, expect, it } from 'vitest'
import { extractLoginBlockedReason } from './login-response'

describe('extractLoginBlockedReason', () => {
  it('从 Discuz XML 响应提取密码次数过多提示', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<root><![CDATA[密码错误次数过多，请 15 分钟后重新登录<script type="text/javascript">
errorhandle_ls('密码错误次数过多，请 15 分钟后重新登录', {});
</script>]]></root>`

    expect(extractLoginBlockedReason(xml))
      .toBe('密码错误次数过多，请 15 分钟后重新登录')
  })

  it('识别明确密码错误', () => {
    expect(extractLoginBlockedReason('<root><![CDATA[密码错误]]></root>')).toBe('密码错误')
  })

  it('普通登录响应不进入阻止状态', () => {
    expect(extractLoginBlockedReason('<root><![CDATA[欢迎回来]]></root>')).toBeNull()
  })
})
