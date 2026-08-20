import { EventEmitter } from "node:events";
import type { AnnouncementRepository } from "./database.js";
import type { FeishuNotifier } from "./feishu.js";
import { BinanceAnnouncementStream } from "./providers/binance.js";
import type { Announcement, AnnouncementInput, Exchange, PollingProvider, ProviderStatus } from "./types.js";

export class AnnouncementCollector {
  readonly events = new EventEmitter();
  private timer: NodeJS.Timeout | null = null;
  private syncing = false;
  private binanceStream: BinanceAnnouncementStream | null = null;
  private readonly statuses = new Map<Exchange, ProviderStatus>([
    ["binance", status("binance", "disabled", "等待 API Key")],
    ["bybit", status("bybit", "polling", "等待首次同步")],
    ["bitget", status("bitget", "polling", "等待首次同步")],
    ["gate", status("gate", "polling", "等待首次同步")],
    ["okx", status("okx", "polling", "等待首次同步")],
  ]);

  constructor(
    private readonly repository: AnnouncementRepository,
    private readonly providers: PollingProvider[],
    private readonly notifier: FeishuNotifier,
    private readonly intervalMs: number,
  ) {
    if (!providers.some((provider) => provider.exchange === "gate")) {
      this.statuses.set("gate", status("gate", "disabled", "已通过配置关闭 Gate MCP"));
    }
  }

  startBinance(credentials: { apiKey: string; apiSecret: string; topic: string }) {
    if (!credentials.apiKey || !credentials.apiSecret) return;
    this.statuses.set("binance", status("binance", "error", "正在连接官方 WebSocket"));
    this.binanceStream = new BinanceAnnouncementStream(
      credentials,
      async (item) => { await this.accept(item, true); },
      (state, message) => this.updateStatus("binance", state, message),
    );
    this.binanceStream.start();
  }

  async start() {
    await this.syncAll();
    this.timer = setInterval(() => void this.syncAll(), this.intervalMs);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.binanceStream?.stop();
  }

  getStatuses() {
    return [...this.statuses.values()];
  }

  async syncAll() {
    if (this.syncing) return { skipped: true };
    this.syncing = true;
    const result: Record<string, { received: number; inserted: number } | { error: string }> = {};
    try {
      await Promise.all(this.providers.map(async (provider) => {
        const hadExistingData = this.repository.count(provider.exchange) > 0;
        try {
          const items = await provider.fetchLatest();
          let inserted = 0;
          for (const item of items.sort((a, b) => a.publishedAt - b.publishedAt)) {
            if (await this.accept(item, hadExistingData)) inserted++;
          }
          this.updateStatus(provider.exchange, "online", `同步正常 · 本次 ${items.length} 条`);
          result[provider.exchange] = { received: items.length, inserted };
        } catch (error) {
          const message = error instanceof Error ? error.message : "未知错误";
          this.updateStatus(provider.exchange, "error", message);
          result[provider.exchange] = { error: message };
        }
      }));
      return result;
    } finally {
      this.syncing = false;
    }
  }

  private async accept(input: AnnouncementInput, shouldNotify: boolean): Promise<Announcement | null> {
    const inserted = this.repository.insert(input);
    if (!inserted) return null;
    if (shouldNotify) this.events.emit("announcement", inserted);
    if (shouldNotify && this.notifier.configured) {
      try {
        await this.notifier.sendAnnouncement(inserted);
      } catch (error) {
        console.error("[feishu] notification failed", error);
      }
    }
    return inserted;
  }

  private updateStatus(exchange: Exchange, stateValue: ProviderStatus["state"], message: string) {
    const previous = this.statuses.get(exchange) ?? status(exchange, stateValue, message);
    this.statuses.set(exchange, {
      ...previous,
      state: stateValue,
      message,
      lastSuccessAt: stateValue === "online" ? Date.now() : previous.lastSuccessAt,
      lastErrorAt: stateValue === "error" ? Date.now() : previous.lastErrorAt,
    });
    this.events.emit("status", this.getStatuses());
  }
}

function status(exchange: Exchange, stateValue: ProviderStatus["state"], message: string): ProviderStatus {
  return { exchange, state: stateValue, message, lastSuccessAt: null, lastErrorAt: null };
}
