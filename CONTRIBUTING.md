# Contributing

## 开发流程

1. 从 `main` 创建分支：`git switch -c feat/short-description`。
2. 使用 Node.js 22.19 或更高版本执行 `npm ci`。
3. 修改 Provider 时，将第三方响应转换成统一的 `AnnouncementInput`，不要让原始字段泄漏到页面层。
4. 提交前执行：`npm run lint && npm test && npm run build:api && npm run build`。
5. 使用 Conventional Commits，例如 `feat(okx): add official announcement provider`。

任何 Secret、Webhook、生产数据库与服务器地址都不能提交到 Git。
