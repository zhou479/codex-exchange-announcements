import { createHash } from "node:crypto";
import type { AnnouncementInput, PollingProvider } from "../types.js";

interface BybitItem {
  title: string;
  description?: string;
  type?: { title?: string; key?: string };
  tags?: string[];
  url: string;
  publishTime?: number;
  dateTimestamp?: number;
}

export class BybitProvider implements PollingProvider {
  readonly exchange = "bybit" as const;

  constructor(private readonly locale = "en-US") {}

  async fetchLatest(): Promise<AnnouncementInput[]> {
    const url = new URL("https://api.bybit.com/v5/announcements/index");
    url.searchParams.set("locale", this.locale);
    url.searchParams.set("limit", "20");

    const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
    if (!response.ok) throw new Error(`Bybit HTTP ${response.status}`);
    const payload = await response.json() as { retCode: number; retMsg: string; result?: { list?: BybitItem[] } };
    if (payload.retCode !== 0) throw new Error(`Bybit ${payload.retCode}: ${payload.retMsg}`);

    return (payload.result?.list ?? []).map((item) => ({
      exchange: this.exchange,
      externalId: stableId(item.url || `${item.title}:${item.publishTime}`),
      title: item.title,
      summary: item.description ?? null,
      content: null,
      category: item.type?.title ?? item.tags?.[0] ?? null,
      sourceUrl: item.url,
      publishedAt: item.publishTime ?? item.dateTimestamp ?? Date.now(),
      language: this.locale,
      rawPayload: item,
    }));
  }
}

function stableId(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
