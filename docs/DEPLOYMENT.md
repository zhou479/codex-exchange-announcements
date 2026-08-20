# 东京云服务器部署与 7×24 运行（IP + 自定义端口）

## 是否适合东京节点

适合。交易所公告服务的数据量小，计算压力很低；东京到亚洲交易所节点通常有较好的网络条件。建议从 Ubuntu 24.04 LTS、2 vCPU、4 GB RAM、40 GB SSD 开始。真正影响 7×24 稳定性的因素是进程自恢复、磁盘持久化、备份、监控和交易所区域访问规则，而不只是机房位置。

部署前需要从服务器上实际测试 Binance、OKX、Bybit、Bitget 与 Gate 的官方域名是否可访问。部分交易所会根据服务器 IP 或账号注册地区限制响应。

## 1. 准备公网 IP、端口和防火墙

当前部署不要求域名，默认通过 `http://服务器公网IP:18080` 访问。

1. 确认服务器拥有固定公网 IPv4。
2. 保留当前可用的 SSH 端口，不需要为了本项目修改 SSH。
3. 安全组开放 `18080/tcp`，推荐只允许你自己的公网 IP 访问。
4. 不开放 `3000` 与 `8787`；它们只在 Docker network 内使用。

`18080` 是 Caddy 的公网入口。Web 的 `3000` 和 API 的 `8787` 是容器内部端口，直接访问 `服务器IP:3000` 失败属于正常现象。

## 2. 安装 Docker

按照 Docker 官方 Ubuntu 文档安装 Docker Engine 与 Compose plugin，然后验证：

```bash
docker version
docker compose version
sudo systemctl enable --now docker
```

不要使用来源不明的一键脚本安装 Docker。

## 3. 获取项目

```bash
git clone git@github.com:YOUR_ACCOUNT/exchange-announcements.git
cd exchange-announcements
cp .env.server.example .env.server
chmod 600 .env.server
```

编辑 `.env.server`：

```env
SITE_URL=http://203.0.113.10:18080
PUBLIC_PORT=18080
ANNOUNCEMENT_LANGUAGE=zh-CN

BINANCE_API_KEY=
BINANCE_API_SECRET=
FEISHU_WEBHOOK_URL=
FEISHU_WEBHOOK_SECRET=
```

把示例 IP 替换为服务器真实公网 IP。`SITE_URL` 必须包含 `http://` 和端口，并且端口必须与 `PUBLIC_PORT` 一致。

真实的 Binance Key、Secret 与飞书 Webhook 只写入服务器上的 `.env.server`，不能提交到 GitHub。

## 4. 校验并启动

```bash
docker compose --env-file .env.server config --quiet
docker compose --env-file .env.server up -d --build
docker compose --env-file .env.server ps
docker compose --env-file .env.server logs -f --tail=200
```

验证：

```bash
curl http://127.0.0.1:18080/backend/health
```

浏览器访问 `http://服务器公网IP:18080`。

## 5. 为什么可以长期运行

- `restart: unless-stopped`：服务器或 Docker 重启后自动恢复三个容器。
- Healthcheck：持续检测 Web 与 API 是否真正响应。
- Caddy：负责统一公网入口和 Web/API 反向代理。
- Docker named volume：SQLite 数据与 Caddy 运行状态不随容器更新消失。
- 日志轮转：单个日志 10 MB，最多保留 5 份，避免撑满磁盘。
- API graceful shutdown：容器升级时先关闭定时器、WebSocket 和 HTTP 服务。

这不能承诺绝对 100% uptime。云厂商维护、交易所 API 故障、DNS 故障与网络封锁仍可能造成中断。合理目标是个人项目级的高可用，而不是跨地域企业级 SLA。

## 6. 备份

手动执行 SQLite online backup：

```bash
./scripts/backup.sh
ls -lh backups/
```

每天凌晨 03:20 备份一次：

```cron
20 3 * * * cd /opt/exchange-announcements && ./scripts/backup.sh >> backups/backup.log 2>&1
```

至少定期把 `backups/` 同步到另一台机器或对象存储。只存在同一块云硬盘上的备份不能防止整盘损坏。

## 7. 更新版本

```bash
git pull --ff-only
docker compose --env-file .env.server up -d --build
docker image prune -f
```

更新后检查：

```bash
docker compose --env-file .env.server ps
curl http://127.0.0.1:18080/backend/health
```

## 8. 监控建议

- 在允许访问 `18080` 的监控节点上，每分钟请求 `/backend/health`。
- 设置服务器磁盘使用率和内存告警。
- 定期查看 `docker compose logs api` 中的数据源错误。
- 飞书机器人只负责业务通知；运维故障最好使用独立机器人或监控服务。

## 9. 当前 HTTP 模式的安全边界

无域名模式使用 HTTP，不适合把管理接口公开给整个互联网。云安全组应将 `18080/tcp` 的来源限制为你自己的公网 IP，不能长期配置为 `0.0.0.0/0`。

Binance Key 与飞书 Webhook 只存在服务器环境变量中，不会发送给浏览器；但 `/backend/api/sync` 与 `/backend/api/debug/feishu` 可以触发后台动作，因此仍必须限制入口访问。

如果后续需要多人或公网访问，应增加域名、HTTPS 和身份认证，或者通过 Tailscale/SSH Tunnel 建立私有访问通道。

## 10. GitHub 的职责边界

当前 GitHub Actions 只做 CI，不会自动登录你的服务器。这是刻意的安全默认值。等服务器 IP、SSH 用户和部署目录确定后，再建立受保护的 GitHub Environment，并将 Host、User 与 SSH private key 保存为 GitHub Actions Secrets，不能写进 workflow 或仓库文件。

## 公告数据保留策略

数据库按交易所分别保留发布日期最新的 20 条公告，五个交易所合计最多保留 100 条。每次写入新公告后会立即删除该交易所更早的数据；服务启动时也会清理升级前已经存在的超额记录。

排序首先依据 published_at 降序；发布时间相同时，优先保留后写入数据库的记录。该限制只作用于主数据库，backups 目录中的历史备份文件仍需按运维策略定期清理。
