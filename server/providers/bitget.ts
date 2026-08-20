import type { AnnouncementInput, PollingProvider } from "../types.js";

interface BitgetItem {
  annId: string;
  annTitle: string;
  annDesc?: string;
  annType?: string;
  annSubType?: string;
  annUrl?: string;
  cTime: string;
  language?: string;
}

export class BitgetProvider implements PollingProvider {
  readonly exchange = "bitget" as const;

  constructor(private readonly language = "en_US") {}

  async fetchLatest(): Promise<AnnouncementInput[]> {
    const url = new URL("https://api.bitget.com/api/v2/public/annoucements");
    url.searchParams.set("language", this.language);
    url.searchParams.set("limit", "10");

    const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
    if (!response.ok) throw new Error(`Bitget HTTP ${response.status}`);
    const payload = await response.json() as { code: string; msg: string; data?: BitgetItem[] };
    if (payload.code !== "00000") throw new Error(`Bitget ${payload.code}: ${payload.msg}`);

    return (payload.data ?? []).map((item) => ({
      exchange: this.exchange,
      externalId: item.annId,
      title: item.annTitle,
      summary: usefulDescription(item.annDesc, item.annType),
      content: null,
      category: item.annSubType ?? item.annType ?? null,
      sourceUrl: item.annUrl ?? null,
      publishedAt: Number(item.cTime),
      language: item.language ?? this.language,
      rawPayload: item,
    }));
  }
}

function usefulDescription(description?: string, announcementType?: string) {
  if (!description || description === announcementType || /^[a-z_]+$/.test(description)) return null;
  return description;
}
