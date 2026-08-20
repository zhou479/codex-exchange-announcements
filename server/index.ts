import cors from "@fastify/cors";
import Fastify from "fastify";
import { z } from "zod";
import { AnnouncementCollector } from "./collector.js";
import { config } from "./config.js";
import { AnnouncementRepository } from "./database.js";
import { FeishuNotifier } from "./feishu.js";
import { BitgetProvider } from "./providers/bitget.js";
import { BybitProvider } from "./providers/bybit.js";
import { GateMcpProvider } from "./providers/gate.js";
import { OkxProvider } from "./providers/okx.js";
import { exchanges } from "./types.js";

const app = Fastify({ logger: { level: "info" } });
await app.register(cors, { origin: [config.WEB_ORIGIN, "http://127.0.0.1:3000"] });

const repository = new AnnouncementRepository(config.DATABASE_PATH);
const notifier = new FeishuNotifier(config.FEISHU_WEBHOOK_URL, config.FEISHU_WEBHOOK_SECRET);
const collector = new AnnouncementCollector(
  repository,
  [
    new BybitProvider(config.ANNOUNCEMENT_LANGUAGE),
    new BitgetProvider(config.ANNOUNCEMENT_LANGUAGE === "zh-CN" ? "zh_CN" : "en_US"),
    ...(config.GATE_MCP_ENABLED ? [new GateMcpProvider()] : []),
    new OkxProvider(config.ANNOUNCEMENT_LANGUAGE),
  ],
  notifier,
  config.POLL_INTERVAL_MS,
);

app.get("/health", async () => ({ ok: true, announcements: repository.count(), now: Date.now() }));

app.get("/api/status", async () => ({
  data: collector.getStatuses(),
  total: repository.count(),
  feishuConfigured: notifier.configured,
}));

app.get("/api/announcements", async (request) => {
  const querySchema = z.object({
    exchange: z.enum(exchanges).optional(),
    q: z.string().trim().max(100).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(30),
    offset: z.coerce.number().int().min(0).default(0),
  });
  const query = querySchema.parse(request.query);
  return {
    data: repository.list({ exchange: query.exchange, query: query.q, limit: query.limit, offset: query.offset }),
    total: repository.count(query.exchange),
  };
});

app.get("/api/announcements/:id", async (request, reply) => {
  const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(request.params);
  const item = repository.getById(id);
  if (!item) return reply.code(404).send({ error: "公告不存在" });
  return { data: item };
});

app.post("/api/debug/feishu", async (_request, reply) => {
  if (!notifier.configured) return reply.code(400).send({ error: "请先在 .env 中配置 FEISHU_WEBHOOK_URL" });
  await notifier.sendTest();
  return { ok: true, message: "测试消息已发送" };
});

app.post("/api/sync", async () => ({ ok: true, result: await collector.syncAll() }));

app.get("/api/events", async (request, reply) => {
  reply.hijack();
  reply.raw.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
    "access-control-allow-origin": request.headers.origin === config.WEB_ORIGIN ? config.WEB_ORIGIN : "http://127.0.0.1:3000",
  });
  reply.raw.write(`event: ready\ndata: ${JSON.stringify({ now: Date.now() })}\n\n`);

  const onAnnouncement = (data: unknown) => reply.raw.write(`event: announcement\ndata: ${JSON.stringify(data)}\n\n`);
  const onStatus = (data: unknown) => reply.raw.write(`event: status\ndata: ${JSON.stringify(data)}\n\n`);
  const keepAlive = setInterval(() => reply.raw.write(": keep-alive\n\n"), 20_000);
  collector.events.on("announcement", onAnnouncement);
  collector.events.on("status", onStatus);

  request.raw.on("close", () => {
    clearInterval(keepAlive);
    collector.events.off("announcement", onAnnouncement);
    collector.events.off("status", onStatus);
  });
});

app.setErrorHandler((error, _request, reply) => {
  app.log.error(error);
  const knownError = error instanceof Error ? error : new Error("Unknown error");
  const statusCode = error instanceof z.ZodError ? 400 : ((knownError as Error & { statusCode?: number }).statusCode ?? 500);
  void reply.code(statusCode).send({ error: statusCode === 500 ? "服务器内部错误" : knownError.message });
});

await app.listen({ host: config.API_HOST, port: config.API_PORT });
collector.startBinance({
  apiKey: config.BINANCE_API_KEY,
  apiSecret: config.BINANCE_API_SECRET,
  topic: config.BINANCE_ANNOUNCEMENT_TOPIC,
});
await collector.start();

const shutdown = async () => {
  collector.stop();
  await app.close();
  process.exit(0);
};
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
