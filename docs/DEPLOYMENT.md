# 东京云服务器部署与 7×24 运行

## 是否适合东京节点

适合。交易所公告服务的数据量小，计算压力很低；东京到亚洲交易所节点通常有较好的网络条件。建议从 Ubuntu 24.04 LTS、2 vCPU、4 GB RAM、40 GB SSD 开始。真正影响 7×24 稳定性的因素是进程自恢复、磁盘持久化、备份、监控和交易所区域访问规则，而不只是机房位置。

部署前需要从服务器上实际测试 Binance、OKX、Bybit、Bitget 与 Gate 的官方域名是否可访问。部分交易所会根据服务器 IP 或账号注册地区限制响应。

## 1. 准备域名和防火墙

1. 给域名添加 `A` 记录，指向东京服务器公网 IP。
2. 安全组只开放 `22/tcp`、`80/tcp`、`443/tcp` 和 `443/udp`。
3. 不开放 `3000` 与 `8787`；它们只在 Docker network 内使用。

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
DOMAIN=announcements.example.com
ANNOUNCEMENT_LANGUAGE=zh-CN

BINANCE_API_KEY=
BINANCE_API_SECRET=
FEISHU_WEBHOOK_URL=
FEISHU_WEBHOOK_SECRET=
```

`DOMAIN` 只写域名，不包含 `https://` 或路径。

## 4. 校验并启动

```bash
docker compose --env-file .env.server config
docker compose --env-file .env.server up -d --build
docker compose --env-file .env.server ps
docker compose --env-file .env.server logs -f --tail=200
```

Caddy 会在 DNS 生效且 80/443 可访问后自动申请和续期 HTTPS 证书。

验证：

```bash
curl https://announcements.example.com/backend/health
```

## 5. 为什么可以长期运行

- `restart: unless-stopped`：服务器或 Docker 重启后自动恢复三个容器。
- Healthcheck：持续检测 Web 与 API 是否真正响应。
- Caddy：负责 HTTPS、证书续期和反向代理。
- Docker named volume：SQLite 与 Caddy 证书不随容器更新消失。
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
curl https://announcements.example.com/backend/health
```

## 8. 监控建议

- 使用外部 uptime monitor 每分钟请求 `/backend/health`。
- 设置服务器磁盘使用率和内存告警。
- 定期查看 `docker compose logs api` 中的数据源错误。
- 飞书机器人只负责业务通知；运维故障最好使用独立机器人或监控服务。

## 9. GitHub 的职责边界

当前 GitHub Actions 只做 CI，不会自动登录你的服务器。这是刻意的安全默认值。等服务器 IP、SSH 用户和部署目录确定后，再建立受保护的 GitHub Environment，并将 Host、User 与 SSH private key 保存为 GitHub Actions Secrets，不能写进 workflow 或仓库文件。
