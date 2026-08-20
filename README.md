# Exchange Announcements

一个使用 Node.js + TypeScript 构建的交易所官方公告聚合站。项目只读取交易所公开、官方的 API、WebSocket 或 MCP，不使用网页爬虫。

## 能做什么

- 聚合 Binance、Bybit、Bitget、Gate、OKX 官方公告。
- SQLite 持久化，并使用 `exchange + external_id` 从数据库层去重。
- 按发布时间形成统一的 title-first feed，点击标题打开官方原文。
- 通过 SSE 实时更新浏览器；新公告可通过飞书机器人推送。
- 首次同步只导入历史公告，不会把旧消息批量推送到飞书。

## 数据源

| 交易所 | 官方通道 | 运行方式 | 备注 |
| --- | --- | --- | --- |
| Binance | Announcement WebSocket | 长连接 | 需要 API Key/Secret；官方 payload 没有原文 URL |
| Bybit | REST API | 默认每 60 秒轮询 | 无需鉴权 |
| Bitget | REST API | 默认每 60 秒轮询 | 无需鉴权 |
| Gate | Gate News MCP | 默认每 60 秒轮询 | Streamable HTTP |
| OKX | REST API | 默认每 60 秒轮询 | 公共模式无须 Key；官方提示约有 5 分钟延迟 |

## 本地运行

要求 Node.js `>= 22.19.0`：

```bash
nvm install 22.19.0
nvm use 22.19.0
npm ci
cp .env.example .env
npm run dev
```

打开：

- Web：http://localhost:3000
- API：http://127.0.0.1:8787
- Health：http://127.0.0.1:8787/health

如果切换过 Node.js major version并出现 `NODE_MODULE_VERSION` 错误，执行：

```bash
npm rebuild better-sqlite3
```

## 配置

`.env` 只用于本地开发，不能提交到 Git：

```env
API_HOST=127.0.0.1
API_PORT=8787
WEB_ORIGIN=http://localhost:3000
DATABASE_PATH=./data/exchange-announcements.sqlite
POLL_INTERVAL_MS=60000
ANNOUNCEMENT_LANGUAGE=zh-CN
GATE_MCP_ENABLED=true

BINANCE_API_KEY=
BINANCE_API_SECRET=
BINANCE_ANNOUNCEMENT_TOPIC=com_announcement_en

FEISHU_WEBHOOK_URL=
FEISHU_WEBHOOK_SECRET=

NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8787
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

修改环境变量后需要重启 `npm run dev`。不要把 Key、Secret 或 Webhook 粘贴到 Issue、截图、聊天记录或前端代码。

## 常用命令

```bash
npm run dev          # 同时运行 Web 与 API
npm run lint         # 静态检查
npm test             # 单元测试
npm run build:api    # 编译 API
npm run build        # 构建 Web production bundle
npm run backup       # 在线备份本地 SQLite
```

飞书配置完成后，在页面点击“测试飞书”，或者执行：

```bash
curl -X POST http://127.0.0.1:8787/api/debug/feishu
```

## 架构

项目采用 Modular Monolith：

```text
Exchange APIs / WebSocket / MCP
               │
               ▼
        Provider normalization
               │
               ▼
   Collector ─ SQLite Repository
       │              │
       ├─ Feishu      └─ REST API
       └─ SSE ─────────── Web UI
```

Web 与 API 分进程运行，是因为交易所 Secret、SQLite、定时任务和 WebSocket 必须留在可信后端。浏览器只读取标准化结果。

## API

```text
GET  /health
GET  /api/status
GET  /api/announcements?exchange=okx&q=listing&limit=30&offset=0
GET  /api/announcements/:id
GET  /api/events
POST /api/sync
POST /api/debug/feishu
```

`POST /api/sync` 与飞书调试接口是管理能力。生产环境不要直接向公网开放 API 的 8787 端口。

## Git 与 GitHub

仓库默认分支为 `main`。第一次连接 GitHub：

```bash
git config user.name "你的 GitHub 名称"
git config user.email "你的 GitHub 邮箱"
git add .
git commit -m "feat: initialize Exchange Announcements"
git remote add origin git@github.com:YOUR_ACCOUNT/exchange-announcements.git
git push -u origin main
```

日常开发：

```bash
git switch -c feat/feature-name
git add path/to/changed-file
git commit -m "feat(scope): describe the change"
git push -u origin feat/feature-name
```

GitHub Actions 会在 push 和 Pull Request 时自动执行 lint、tests、API build 与 Web build。Dependabot 每月检查 npm 和 Actions 依赖。详细协作规范见 [CONTRIBUTING.md](./CONTRIBUTING.md)。

## 东京云服务器部署

已经提供 Docker Compose、Caddy 反向代理、健康检查、日志轮转、容器自恢复和 SQLite 在线备份。当前服务器部署模式使用公网 IP 与自定义高位端口，不要求域名。完整步骤见 [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md)。

快速入口：

```bash
cp .env.server.example .env.server
# 填写 SITE_URL、PUBLIC_PORT 与 Secret
npm run docker:config
npm run docker:up
npm run docker:logs
```

## 验证

```bash
npm run lint
npm test
npm run build:api
npm run build
```

UI 十轮迭代过程与设计理由见 [docs/DESIGN_ITERATIONS.md](./docs/DESIGN_ITERATIONS.md)。
