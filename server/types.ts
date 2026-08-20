export const exchanges = ["binance", "bybit", "bitget", "gate", "okx"] as const;

export type Exchange = (typeof exchanges)[number];
export type ProviderState = "online" | "polling" | "disabled" | "unsupported" | "error";

export interface AnnouncementInput {
  exchange: Exchange;
  externalId: string;
  title: string;
  summary: string | null;
  content: string | null;
  category: string | null;
  sourceUrl: string | null;
  publishedAt: number;
  language: string;
  rawPayload?: unknown;
}

export interface Announcement extends AnnouncementInput {
  id: number;
  fetchedAt: number;
}

export interface ProviderStatus {
  exchange: Exchange;
  state: ProviderState;
  message: string;
  lastSuccessAt: number | null;
  lastErrorAt: number | null;
}

export interface PollingProvider {
  readonly exchange: Exchange;
  fetchLatest(): Promise<AnnouncementInput[]>;
}
