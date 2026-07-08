# AshHelper

aish123.vip 自动**领奖 / 签到** + 论坛搜索 Chrome 助手（Manifest V3）。

图标：紫色圆角底 + 「爱」字。

## 功能

- 每 5 小时自动调用矿工领奖接口（冷却固定 **5 小时**，不暴露配置）
- 每天 0 点（`Asia/Shanghai`）自动签到，签到状态跨天去重
- 登录态失效 → 自动用配置好的凭据尝试重登（凭据为空则只暂停 + 通知）
- 登录态失效期间：暂停所有任务、桌面通知 "AshHelper 已暂停"、Options 顶部红条，每 5 分钟自检；连续 12 次失败后降频到 60 分钟
- 登录态恢复：自动重建 alarms、桌面通知 "AshHelper 已恢复"
- 论坛搜索：按作者在指定板块分页爬取，关键词可空，结果在新标签页打开
- 单体全屏 Options 页面（含「设置 / 搜索 / 日志」三个 tab），支持「立即检查」按钮实时反映任务结果（含「上次成功」/「下次调用」）
- 总开关 `enabled` 默认 **开**，**关**时插件只检查登录态、不跑任何任务；从关→开会立即触发登录 → 签到 → 领奖

## 安装

```bash
npm install
npm run build
```

打开 `chrome://extensions/` → 打开**开发者模式** → 点**加载已解压的扩展程序** → **必须选择 `dist/` 目录，不要选项目根目录**。

> ⚠️ **关键**：选错目录会报 `Service worker registration failed. Status code: 11`，因为根目录里的 service worker 是 `.ts` 源文件，Chrome 不会编译。Vite 构建产物在 `dist/`，里面的 service worker 已经是编译后的 `.js`。

## 使用

打开 Options 页面有 3 种方式（任选一种）：

1. 点浏览器右上角 AshHelper 图标
2. `chrome://extensions/` → AshHelper → 「扩展程序选项」
3. 直接打开：`chrome-extension://<extension-id>/src/options/options.html`

### 设置 tab

- **总开关**：iOS 风格 switch
- **运行状态**：暂停 / 运行中 + 最近签到日期
- **立即检查**：手动触发现场执行一次（登录 → 签到 → 领奖），三个 pill 即时刷新；签到 / 领奖卡片下方分两行展示「上次成功」与「下次调用」
- **基础配置**：站点 URL（默认 `https://www.aish123.vip`，所有内部 URL 基于此派生）、自动登录凭据（明文保存）
- **保存配置**按钮：立即写入并触发 alarms 重建
- **快速操作**：打开扩展管理页 / 清空日志

### 论坛搜索 tab

- 输入关键词（**可空**——空则匹配所有帖子）
- 选择板块（楼凤 fid=12 / 场所 fid=13）
- 配页数 / 每页重试次数 / 重试等待
- 点「开始搜索」→ 状态实时刷新 → 结果列表点开新标签

### 运行日志 tab

- 最近 200 条日志，按时间倒序
- 错误 / 警告 / 信息 / 调试 4 级

## 配置项

存储于 `chrome.storage.local`。

| 字段 | 默认值 | 说明 |
|---|---|---|
| `enabled` | `true` | **总开关**：关闭后插件只检查登录态，不跑任何任务 |
| `baseUrl` | `https://www.aish123.vip` | 站点根地址，所有内部 URL 基于此派生（签到、领奖、自动登录、论坛搜索均使用此值） |
| `loginUsername` / `loginPassword` | `""` | 自动登录凭据（明文保存）；为空时失去登录态后不会自动重登，仅发通知 |
| `timezone` | `Asia/Shanghai` | 签到任务日期与触发时刻的时区 |

> 领奖与签到任务始终启用（已移除独立开关），领奖冷却固定 **5 小时**。

## 任务调度策略

- **签到**：单点 alarm 调度，目标是 `今天/明天 00:05`（按 `timezone`）；成功后写入 `dailySignRecord[today]='success'`，并把下一次 alarm 排到次日 00:05；当天重复触发会被 `dailySignRecord` 拦下；失败 → 30 分钟后重试。
- **领奖**：单点 alarm 调度；成功后下一次 = `now + 5h`；未达标 / 网络错 → 5 分钟后重试。
- **登录自检**：仅在 `state.notLoggedInSince` 有值时存在（`periodInMinutes = 5`）；连续 12 次失败后降频到 `60` 分钟。

## 登录态失效处理

1. 暂停所有任务（清掉 `claim` / `sign` alarms）
2. 桌面通知 "AshHelper 已暂停"
3. Options 页面顶部出现红条
4. 每 5 分钟自检一次（带自动登录尝试）
5. 恢复后自动重建 alarms + 桌面通知 "AshHelper 已恢复"

## 开发

```bash
npm run dev      # CRX HMR 开发模式
npm run build    # tsc --noEmit + Vite 生产构建
```

## 项目结构

```
src/
├── shared/
│   ├── types.ts                       # Config / State / LogEntry / CheckReport
│   └── defaults.ts                    # DEFAULT_CONFIG / DEFAULT_STATE
├── background/
│   ├── service-worker.ts              # MV3 入口；onInstalled/onStartup/onAlarm/onMessage/onActionClicked/onChanged
│   ├── alarms.ts                      # createAllAlarms / clearAllAlarms
│   ├── search.ts                      # 论坛搜索（按作者分页）
│   ├── login-detect.ts                # isLoginPage / extractFormhash
│   ├── login-state.ts                 # markNotLoggedIn / checkLogin（暂停 + 自检）
│   ├── formhash.ts                    # 抓取 + 30 分钟 session 缓存
│   ├── errors.ts                      # AppError + 工厂
│   ├── retry.ts                       # withRetry
│   ├── logger.ts                      # 环形缓冲日志（200 条）
│   ├── storage.ts                     # chrome.storage 类型化封装
│   └── tasks/
│       ├── claim.ts                   # 领奖
│       ├── claim-schedule.ts          # 领奖动态单点 alarm
│       ├── sign.ts                    # 签到
│       ├── sign-schedule.ts           # 签到动态单点 alarm（含时区计算）
│       └── login.ts                   # 自动登录
└── options/
    ├── options.html                   # 单体全屏页面：3 个 tab
    ├── options.css
    └── options.ts                     # DOM 逻辑 + 与 SW 双向消息
```

## 文档

- 设计文档：`docs/superpowers/specs/2026-07-03-ashhelper-design.md`
- 再生实施计划：`docs/superpowers/plans/2026-07-08-ashhelper-regenerate.md`

## License

MIT
