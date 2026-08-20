import { createHash } from "node:crypto";
import type { AnnouncementInput, PollingProvider } from "../types.js";

interface OkxAnnouncement {
  annType: string;
  title: string;
  url: string;
  pTime: string;
  businessPTime: string;
}

interface OkxResponse {
  code: string;
  msg: string;
  data?: Array<{
    details?: OkxAnnouncement[];
    totalPage?: string;
  }>;
}

export class OkxProvider implements PollingProvider {
  readonly exchange = "okx" as const;

  constructor(
    private readonly language = "en-US",
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async fetchLatest(): Promise<AnnouncementInput[]> {
    const url = new URL("https://www.okx.com/api/v5/support/announcements");
    url.searchParams.set("page", "1");

    const response = await this.fetcher(url, {
      headers: { "accept-language": normalizeLanguage(this.language) },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error(`OKX HTTP ${response.status}`);

    const payload = await response.json() as OkxResponse;
    if (payload.code !== "0") throw new Error(`OKX ${payload.code}: ${payload.msg}`);

    return (payload.data?.[0]?.details ?? [])
      .filter((item) => item.title && item.url && Number.isFinite(Number(item.pTime)))
      .map((item) => ({
        exchange: this.exchange,
        externalId: stableId(item.url),
        title: item.title,
        summary: null,
        content: null,
        category: item.annType || null,
        sourceUrl: item.url,
        publishedAt: Number(item.pTime),
        language: normalizeLanguage(this.language),
        rawPayload: item,
      }));
  }
}

function normalizeLanguage(language: string) {
  return language.toLowerCase().startsWith("zh") ? "zh-CN" : "en-US";
}

function stableId(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
