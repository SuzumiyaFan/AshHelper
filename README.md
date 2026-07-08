# AshHelper

aish123.vip 自动跳转 / 领奖 / 签到 + 论坛搜索 Chrome 助手（Manifest V3）。

## 功能

- 每 10 分钟自动跳转 aish123.vip 标签页到指定 URL
- 每 5 小时自动调用矿工领奖接口
- 每天 0 点（Asia/Shanghai）自动签到
- 登录态失效自动暂停 + 桌面通知 + 5 分钟自检恢复
- 论坛搜索：按关键词在指定板块分页搜索帖子，关键词可空，结果在新标签页打开
- 单体全屏 Options 页面（含「设置 / 搜索 / 日志」三个 tab）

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

- 跳转 URL、领奖防抖、三个任务开关
- 点「保存配置」即生效（自动重建 alarms）

### 论坛搜索 tab

- 输入关键词（**可空**——空则匹配所有帖子）
- 选择板块（楼凤 fid=12 / 场所 fid=13）
- 配页数 / 重试 / 重试等待
- 点「开始搜索」→ 状态实时刷新 → 结果列表点开新标签

### 运行日志 tab

- 最近 200 条日志，按时间倒序
- 错误 / 警告 / 信息 / 调试 4 级

## 配置项

| 字段 | 默认值 | 说明 |
|---|---|---|
| `enabled` | `true` | **总开关**：关闭后插件只检查登录态，不跑任何任务 |
| `baseUrl` | `https://www.aish123.vip` | 站点根地址，所有内部 URL 基于此派生 |
| `loginUsername` / `loginPassword` | `""` | 自动登录凭据（明文保存在 `chrome.storage.local`）；为空时失去登录态后不会自动重登 |
| `timezone` | `Asia/Shanghai` | 签到任务的日期时区 |

> 领奖与签到任务始终启用（移除独立开关），领奖冷却固定为 **5 小时**。

## 登录态失效处理

1. 暂停所有任务
2. 桌面通知 "AshHelper 已暂停"
3. Options 页面顶部出现红条
4. 每 5 分钟自检一次
5. 恢复后自动重建 + 桌面通知

## 开发

```bash
npm run dev      # CRX HMR 开发模式
npm run build    # tsc --noEmit + Vite 生产构建
```

## 项目结构

```
src/
├── shared/
│   ├── types.ts            # Config / State / LogEntry
│   └── defaults.ts         # DEFAULT_CONFIG / DEFAULT_STATE
├── background/
│   ├── service-worker.ts   # 入口：onInstalled/onStartup/onAlarm/onMessage/onActionClicked
│   ├── search.ts           # 论坛搜索
│   ├── alarms.ts           # 三个 alarm 的创建/清理（含时区计算）
│   ├── login-detect.ts     # 登录页特征检测
│   ├── login-state.ts      # markNotLoggedIn / checkLogin
│   ├── formhash.ts         # 抓取 + 30 分钟会话缓存
│   ├── errors.ts           # AppError + 工厂
│   ├── retry.ts            # withRetry
│   ├── logger.ts           # 环形缓冲日志（200 条）
│   ├── storage.ts          # chrome.storage 类型化封装
│   └── tasks/
│       ├── jump.ts
│       ├── claim.ts
│       └── sign.ts
└── options/
    ├── options.html        # 单体全屏页面：3 个 tab
    ├── options.css
    └── options.ts
```

## 文档

- 设计文档：`docs/superpowers/specs/2026-07-03-ashhelper-design.md`
- 实施计划：`docs/superpowers/plans/2026-07-03-ashhelper-v1.md`

## License

MIT
