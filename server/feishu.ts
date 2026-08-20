import { createHmac } from "node:crypto";
import type { Announcement } from "./types.js";

export class FeishuNotifier {
  constructor(private readonly webhookUrl: string, private readonly secret: string) {}

  get configured() {
    return Boolean(this.webhookUrl);
  }

  async sendTest() {
    return this.send({
      msg_type: "interactive",
      card: {
        header: { template: "green", title: { tag: "plain_text", content: "Exchange Announcements 连接成功" } },
        elements: [
          { tag: "div", text: { tag: "lark_md", content: "✅ 飞书机器人配置有效，后续新公告会通过此机器人推送。" } },
          { tag: "note", elements: [{ tag: "plain_text", content: new Date().toLocaleString("zh-CN") }] },
        ],
      },
    });
  }

  async sendAnnouncement(item: Announcement) {
    const exchange = item.exchange.toUpperCase();
    const elements: unknown[] = [
      { tag: "div", text: { tag: "lark_md", content: `**${escapeMarkdown(item.title)}**` } },
      { tag: "note", elements: [{ tag: "plain_text", content: `${exchange} · ${item.category ?? "General"} · ${new Date(item.publishedAt).toLocaleString("zh-CN")}` }] },
    ];
    if (item.sourceUrl) {
      elements.push({ tag: "action", actions: [{ tag: "button", text: { tag: "plain_text", content: "查看官方原文" }, url: item.sourceUrl, type: "primary" }] });
    }
    return this.send({
      msg_type: "interactive",
      card: { header: { template: "blue", title: { tag: "plain_text", content: `🔔 ${exchange} 新公告` } }, elements },
    });
  }

  private async send(payload: Record<string, unknown>) {
    if (!this.webhookUrl) throw new Error("尚未配置 FEISHU_WEBHOOK_URL");
    const body = this.secret ? { ...payload, ...sign(this.secret) } : payload;
    const response = await fetch(this.webhookUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    const result = await response.json() as { code?: number; StatusCode?: number; msg?: string; StatusMessage?: string };
    const code = result.code ?? result.StatusCode ?? 0;
    if (!response.ok || code !== 0) throw new Error(result.msg ?? result.StatusMessage ?? `飞书 HTTP ${response.status}`);
    return result;
  }
}

function sign(secret: string) {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = createHmac("sha256", `${timestamp}\n${secret}`).update("").digest("base64");
  return { timestamp, sign: signature };
}

function escapeMarkdown(value: string) {
  const specialCharacters = "\\`*_{}[]()#+.!|>-";
  return [...value].map((character) => specialCharacters.includes(character) ? `\\${character}` : character).join("");
}
