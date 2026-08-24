# 自动登录阻止设计

## 目标

当网站明确返回密码错误次数过多或凭据错误时，提示具体错误并停止所有自动登录自检；只有用户手动点击“立即检查”才再次尝试。

## 状态

在 `State` 增加：

```typescript
loginBlockedReason?: string
```

该字段持久化到 `chrome.storage.local`，浏览器重启后仍保持阻止状态。

## 行为

1. 登录 POST 响应包含“密码错误次数过多”“密码错误”等明确凭据错误时：
   - 保存服务器错误文本到 `loginBlockedReason`；
   - 清除 `login-check`、`sign`、`claim` alarms；
   - 写入 error 日志并发送桌面通知；
   - 返回 `blocked`，不执行自动重试。
2. 自动触发入口（启动、alarm、自检）发现 `loginBlockedReason` 后立即返回，不请求登录接口。
3. Options 页面显示“自动登录已停止”及服务器错误原因。
4. 用户点击“立即检查”时：
   - 允许一次登录尝试，即使服务器等待时间尚未结束；
   - 尝试前清除旧阻止状态；
   - 成功后恢复签到和领奖调度；
   - 再次收到凭据错误则重新进入阻止状态。
5. 网络错误、未知响应不进入持久阻止状态，继续使用现有失败调度。
6. Options 登录卡片按以下优先级渲染：
   - `loginBlockedReason`：显示失败和具体错误；
   - `lastLoginAt` 晚于 `lastCheckReport.ts`：显示登录成功及最新登录时间；
   - 否则显示 `lastCheckReport.login`。
   `state` 更新会触发现有 `storage.onChanged`，因此自动登录成功后页面立即刷新。

## 测试

- 从 XML/CDATA 登录响应提取凭据错误文本。
- 凭据错误返回 `blocked`，不进入重试。
- 阻止状态下自动入口不调用登录接口。
- 手动检查会解除阻止并尝试一次。
- 登录成功清除阻止状态并恢复 alarms。
- 自动登录成功更新 `lastLoginAt` 后，旧检查报告不能继续覆盖登录卡片。

## 非目标

- 不绕过网站的 15 分钟限制。
- 不自动修改用户凭据。
- 不改变签到和领奖的正常调度周期。
