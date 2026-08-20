"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Exchange = "binance" | "bybit" | "bitget" | "gate" | "okx";
type ProviderState = "online" | "polling" | "disabled" | "unsupported" | "error";

interface Announcement {
  id: number;
  exchange: Exchange;
  externalId: string;
  title: string;
  summary: string | null;
  content: string | null;
  category: string | null;
  sourceUrl: string | null;
  publishedAt: number;
  fetchedAt: number;
  language: string;
}

interface ProviderStatus {
  exchange: Exchange;
  state: ProviderState;
  message: string;
  lastSuccessAt: number | null;
  lastErrorAt: number | null;
}

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8787";
const exchangeNames: Record<Exchange, string> = {
  binance: "Binance", bybit: "Bybit", bitget: "Bitget", gate: "Gate", okx: "OKX",
};
const exchanges: Exchange[] = ["binance", "bybit", "bitget", "gate", "okx"];

export function Dashboard() {
  const [items, setItems] = useState<Announcement[]>([]);
  const [statuses, setStatuses] = useState<ProviderStatus[]>([]);
  const [total, setTotal] = useState(0);
  const [exchange, setExchange] = useState<Exchange | "all">("all");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feishuConfigured, setFeishuConfigured] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [testingFeishu, setTestingFeishu] = useState(false);

  const loadData = useCallback(async () => {
    const params = new URLSearchParams({ limit: "50" });
    if (exchange !== "all") params.set("exchange", exchange);
    if (debouncedQuery) params.set("q", debouncedQuery);
    try {
      const [announcementResponse, statusResponse] = await Promise.all([
        fetch(`${API_BASE}/api/announcements?${params}`, { cache: "no-store" }),
        fetch(`${API_BASE}/api/status`, { cache: "no-store" }),
      ]);
      if (!announcementResponse.ok || !statusResponse.ok) throw new Error("API 返回异常");
      const announcementPayload = await announcementResponse.json() as { data: Announcement[] };
      const statusPayload = await statusResponse.json() as { data: ProviderStatus[]; total: number; feishuConfigured: boolean };
      setItems(announcementPayload.data);
      setStatuses(statusPayload.data);
      setTotal(statusPayload.total);
      setFeishuConfigured(statusPayload.feishuConfigured);
      setError(null);
    } catch {
      setError("无法连接本地 API，请确认服务正在运行。");
    } finally {
      setLoading(false);
    }
  }, [exchange, debouncedQuery]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadData(), 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  useEffect(() => {
    const events = new EventSource(`${API_BASE}/api/events`);
    const refresh = () => void loadData();
    events.addEventListener("announcement", refresh);
    events.addEventListener("status", refresh);
    return () => events.close();
  }, [loadData]);

  const onlineCount = statuses.filter((item) => item.state === "online").length;
  const lastSync = useMemo(() => Math.max(0, ...statuses.map((item) => item.lastSuccessAt ?? 0)), [statuses]);

  async function syncNow() {
    setSyncing(true);
    try { await fetch(`${API_BASE}/api/sync`, { method: "POST" }); await loadData(); }
    finally { setSyncing(false); }
  }

  async function testFeishu() {
    setTestingFeishu(true);
    try {
      const response = await fetch(`${API_BASE}/api/debug/feishu`, { method: "POST" });
      const payload = await response.json() as { error?: string };
      window.alert(response.ok ? "飞书测试消息发送成功" : payload.error ?? "发送失败");
    } finally { setTestingFeishu(false); }
  }

  return (
    <main className="shell" id="top">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Exchange Announcements 首页">
          <span className="brand-dot" aria-hidden="true" />
          <span>Exchange Announcements</span>
        </a>
        <div className="top-actions">
          <button className="quiet-button" type="button" onClick={testFeishu} disabled={!feishuConfigured || testingFeishu}>
            {testingFeishu ? "发送中…" : feishuConfigured ? "测试飞书" : "飞书未配置"}
          </button>
          <div className="live-state"><span />{onlineCount}/{exchanges.length} sources live</div>
        </div>
      </header>

      <section className="hero" aria-labelledby="hero-title">
        <div>
          <p className="kicker">OFFICIAL EXCHANGE INTELLIGENCE</p>
          <h1 id="hero-title">所有官方公告，<br /><em>归于一处。</em></h1>
        </div>
        <div className="hero-aside">
          <p>持续读取主流交易所的官方数据源。一个安静、清晰、可信的公告时间线。</p>
          <div className="hero-metrics">
            <span><b>{total}</b><small>已收录公告</small></span>
            <span><b>{onlineCount}</b><small>在线数据源</small></span>
          </div>
        </div>
      </section>

      <section className="sources" aria-label="数据源状态">
        <div className="section-label">Sources</div>
        <div className="source-list">
          {exchanges.map((name) => {
            const current = statuses.find((item) => item.exchange === name);
            return <div className="source" key={name} title={current?.message ?? "正在读取状态"}>
              <span className={`source-dot ${current?.state ?? "polling"}`} />
              <strong>{exchangeNames[name]}</strong>
              <small>{sourceState(current?.state)}</small>
            </div>;
          })}
        </div>
      </section>

      <section className="feed" aria-labelledby="feed-title">
        <div className="feed-heading">
          <div>
            <p className="section-label">LATEST</p>
            <h2 id="feed-title">最新公告</h2>
          </div>
          <div className="sync-area">
            <span>{lastSync ? `更新于 ${formatDateTime(lastSync)}（UTC+8）` : "等待首次同步"}</span>
            <button type="button" className="sync-button" onClick={syncNow} disabled={syncing}>{syncing ? "同步中…" : "立即同步"}</button>
          </div>
        </div>

        <div className="toolbar">
          <label className="search"><span aria-hidden="true">⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索公告" aria-label="搜索公告" /></label>
          <div className="exchange-tabs" role="group" aria-label="筛选交易所">
            <button className={exchange === "all" ? "active" : ""} onClick={() => setExchange("all")} type="button">全部</button>
            {exchanges.map((name) => <button className={exchange === name ? "active" : ""} onClick={() => setExchange(name)} type="button" key={name}>{exchangeNames[name]}</button>)}
          </div>
        </div>

        {error && <div className="notice error-notice"><b>数据服务未连接</b><span>{error}</span></div>}
        {!error && !loading && items.length === 0 && <div className="notice"><b>还没有公告</b><span>首次启动会自动同步官方数据源。</span></div>}
        {loading ? <div className="loading-list" aria-label="正在加载"><span /><span /><span /></div> : (
          <div className="announcement-list">
            {items.map((item) => <AnnouncementRow item={item} key={item.id} />)}
          </div>
        )}
      </section>

      <footer><span>Exchange Announcements</span><span>Official sources only · No scraping</span></footer>
    </main>
  );
}

function AnnouncementRow({ item }: { item: Announcement }) {
  const content = <>
    <div className="announcement-time"><time dateTime={new Date(item.publishedAt).toISOString()} title="北京时间（UTC+8）">{formatDateTime(item.publishedAt)}</time></div>
    <div className="announcement-body">
      <div className="announcement-meta"><span className={`exchange-name ${item.exchange}`}>{exchangeNames[item.exchange]}</span><span>{humanCategory(item.category)}</span></div>
      <h3>{item.title}</h3>
    </div>
    <span className="arrow" aria-hidden="true">{item.sourceUrl ? "↗" : "—"}</span>
  </>;

  if (!item.sourceUrl) {
    return <article className="announcement announcement-unlinked" title="该官方数据源未提供原文链接">{content}</article>;
  }
  return <a className="announcement" href={item.sourceUrl} target="_blank" rel="noopener noreferrer" aria-label={`${item.title}（打开官方原文）`}>{content}</a>;
}

function sourceState(state?: ProviderState) {
  if (state === "online") return "Live";
  if (state === "error") return "Retrying";
  if (state === "disabled") return "Setup";
  if (state === "unsupported") return "Unavailable";
  return "Connecting";
}

function humanCategory(value: string | null) {
  return value?.replace(/^announcements[-_]/, "").replace(/[-_]+/g, " ") ?? "General";
}

const dateTimeFormatter = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function formatDateTime(timestamp: number) {
  const values = Object.fromEntries(
    dateTimeFormatter
      .formatToParts(new Date(timestamp))
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  return values.year + "-" + values.month + "-" + values.day
    + " " + values.hour + ":" + values.minute + ":" + values.second;
}
