import { createHash, createHmac, randomBytes } from "node:crypto";
import WebSocket from "ws";
import type { AnnouncementInput } from "../types.js";

interface BinanceAnnouncement {
  catalogId: number;
  catalogName?: string;
  publishDate: number;
  title: string;
  body?: string;
  disclaimer?: string;
}

export class BinanceAnnouncementStream {
  private socket: WebSocket | null = null;
  private pingTimer: NodeJS.Timeout | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempts = 0;
  private manuallyStopped = false;

  constructor(
    private readonly credentials: { apiKey: string; apiSecret: string; topic: string },
    private readonly onAnnouncement: (announcement: AnnouncementInput) => Promise<void>,
    private readonly onState: (state: "online" | "error", message: string) => void,
  ) {}

  start() {
    this.manuallyStopped = false;
    this.connect();
  }

  stop() {
    this.manuallyStopped = true;
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.socket?.close();
  }

  private connect() {
    const timestamp = Date.now();
    const params = new URLSearchParams({
      random: randomBytes(16).toString("hex"),
      recvWindow: "30000",
      timestamp: String(timestamp),
      topic: this.credentials.topic,
    });
    params.sort();
    const signature = createHmac("sha256", this.credentials.apiSecret).update(params.toString()).digest("hex");
    params.set("signature", signature);

    this.socket = new WebSocket(`wss://api.binance.com/sapi/wss?${params.toString()}`, {
      headers: { "X-MBX-APIKEY": this.credentials.apiKey },
    });

    this.socket.on("open", () => {
      this.reconnectAttempts = 0;
      this.onState("online", "官方 WebSocket 已连接");
      this.pingTimer = setInterval(() => this.socket?.ping(), 30_000);
    });

    this.socket.on("message", (buffer) => {
      void this.handleMessage(buffer.toString()).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "未知消息格式";
        this.onState("error", `公告解析失败：${message}`);
      });
    });

    this.socket.on("error", (error) => {
      this.onState("error", error.message);
    });

    this.socket.on("close", () => {
      if (this.pingTimer) clearInterval(this.pingTimer);
      if (!this.manuallyStopped) this.scheduleReconnect();
    });
  }

  private async handleMessage(raw: string) {
    const envelope = JSON.parse(raw) as { type?: string; topic?: string; data?: string | BinanceAnnouncement };
    if (envelope.type !== "DATA" || !envelope.data) return;
    const data = typeof envelope.data === "string" ? JSON.parse(envelope.data) as BinanceAnnouncement : envelope.data;
    const externalId = createHash("sha256")
      .update(`binance:${data.publishDate}:${data.catalogId}:${data.title}`)
      .digest("hex");
    await this.onAnnouncement({
      exchange: "binance",
      externalId,
      title: data.title,
      summary: textSummary(data.body ?? ""),
      content: data.body ?? null,
      category: data.catalogName ?? null,
      sourceUrl: null,
      publishedAt: data.publishDate,
      language: "en",
      rawPayload: data,
    });
  }

  private scheduleReconnect() {
    const delay = Math.min(30_000, 1_000 * 2 ** this.reconnectAttempts++);
    this.onState("error", `${Math.round(delay / 1000)} 秒后自动重连`);
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }
}

function textSummary(html: string) {
  const plain = html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  return plain ? `${plain.slice(0, 220)}${plain.length > 220 ? "…" : ""}` : null;
}
