import type { AnnouncementInput, PollingProvider } from "../types.js";
import { EnvHttpProxyAgent, fetch as undiciFetch } from "undici";

interface GateItem {
  id: string;
  title: string;
  content?: string;
  classify_name?: string;
  notice_type?: string;
  url?: string;
  publish_time: string;
  lang?: string;
}

interface McpResponse<T> {
  error?: { code: number; message: string };
  result?: T;
}

export class GateMcpProvider implements PollingProvider {
  readonly exchange = "gate" as const;
  private readonly endpoint = "https://api.gatemcp.ai/mcp/news";
  private readonly dispatcher = new EnvHttpProxyAgent();

  async fetchLatest(): Promise<AnnouncementInput[]> {
    const initialized = await undiciFetch(this.endpoint, {
      method: "POST",
      headers: mcpHeaders(),
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "exchange-announcements", version: "0.1.0" } },
      }),
      signal: AbortSignal.timeout(12_000),
      dispatcher: this.dispatcher,
    });
    if (!initialized.ok) throw new Error(`Gate MCP initialize HTTP ${initialized.status}`);
    const sessionId = initialized.headers.get("mcp-session-id");
    if (!sessionId) throw new Error("Gate MCP 未返回 session id");

    const response = await undiciFetch(this.endpoint, {
      method: "POST",
      headers: { ...mcpHeaders(), "mcp-session-id": sessionId },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "news_feed_get_exchange_announcements",
          arguments: { exchange: "gate", announcement_type: "all", limit: 20 },
        },
      }),
      signal: AbortSignal.timeout(20_000),
      dispatcher: this.dispatcher,
    });
    if (!response.ok) throw new Error(`Gate MCP call HTTP ${response.status}`);
    const envelope = await response.json() as McpResponse<{ content?: Array<{ type: string; text?: string }>; isError?: boolean }>;
    if (envelope.error) throw new Error(`Gate MCP ${envelope.error.code}: ${envelope.error.message}`);
    if (envelope.result?.isError) throw new Error("Gate MCP tool 返回错误");
    const text = envelope.result?.content?.find((item) => item.type === "text")?.text;
    if (!text) return [];
    const payload = JSON.parse(text) as { items?: GateItem[] };

    return (payload.items ?? []).map((item) => ({
      exchange: this.exchange,
      externalId: item.id,
      title: item.title,
      summary: summarize(item.content ?? ""),
      content: item.content ?? null,
      category: item.classify_name || mapNoticeType(item.notice_type),
      sourceUrl: item.url ?? null,
      publishedAt: Number(item.publish_time) * 1000,
      language: item.lang ?? "en",
      rawPayload: item,
    }));
  }
}

function mcpHeaders() {
  return { "content-type": "application/json", accept: "application/json, text/event-stream" };
}

function summarize(value: string) {
  const text = value.replace(/\s+/g, " ").trim();
  return text ? `${text.slice(0, 220)}${text.length > 220 ? "…" : ""}` : null;
}

function mapNoticeType(value?: string) {
  const known: Record<string, string> = { "1": "listing", "2": "delisting", "3": "maintenance", "99": "general" };
  return value ? (known[value] ?? `type ${value}`) : null;
}
