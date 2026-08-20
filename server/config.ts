import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  API_HOST: z.string().default("127.0.0.1"),
  API_PORT: z.coerce.number().int().positive().default(8787),
  WEB_ORIGIN: z.string().url().default("http://localhost:3000"),
  DATABASE_PATH: z.string().default("./data/exchange-announcements.sqlite"),
  POLL_INTERVAL_MS: z.coerce.number().int().min(15_000).default(60_000),
  ANNOUNCEMENT_LANGUAGE: z.string().default("en-US"),
  GATE_MCP_ENABLED: z.enum(["true", "false"]).default("true").transform((value) => value === "true"),
  BINANCE_API_KEY: z.string().default(""),
  BINANCE_API_SECRET: z.string().default(""),
  BINANCE_ANNOUNCEMENT_TOPIC: z.string().default("com_announcement_en"),
  FEISHU_WEBHOOK_URL: z.union([z.literal(""), z.string().url()]).default(""),
  FEISHU_WEBHOOK_SECRET: z.string().default(""),
});

export const config = envSchema.parse(process.env);
