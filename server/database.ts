import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { exchanges, type Announcement, type AnnouncementInput, type Exchange } from "./types.js";

const MAX_ANNOUNCEMENTS_PER_EXCHANGE = 20;

export class AnnouncementRepository {
  private readonly db: Database.Database;

  constructor(databasePath: string) {
    const absolutePath = resolve(databasePath);
    mkdirSync(dirname(absolutePath), { recursive: true });
    this.db = new Database(absolutePath);
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("foreign_keys = ON");
    this.migrate();
    for (const exchange of exchanges) this.pruneExchange(exchange);
  }

  private migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS announcements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        exchange TEXT NOT NULL,
        external_id TEXT NOT NULL,
        title TEXT NOT NULL,
        summary TEXT,
        content TEXT,
        category TEXT,
        source_url TEXT,
        published_at INTEGER NOT NULL,
        fetched_at INTEGER NOT NULL,
        language TEXT NOT NULL,
        raw_payload TEXT,
        UNIQUE(exchange, external_id)
      );
      CREATE INDEX IF NOT EXISTS idx_announcements_published_at
        ON announcements(published_at DESC);
      CREATE INDEX IF NOT EXISTS idx_announcements_exchange_published_at
        ON announcements(exchange, published_at DESC);
    `);
    this.db.pragma("optimize");
  }

  insert(input: AnnouncementInput): Announcement | null {
    const result = this.db.prepare(`
      INSERT OR IGNORE INTO announcements (
        exchange, external_id, title, summary, content, category,
        source_url, published_at, fetched_at, language, raw_payload
      ) VALUES (
        @exchange, @externalId, @title, @summary, @content, @category,
        @sourceUrl, @publishedAt, @fetchedAt, @language, @rawPayload
      )
    `).run({
      ...input,
      fetchedAt: Date.now(),
      rawPayload: input.rawPayload ? JSON.stringify(input.rawPayload) : null,
    });

    if (result.changes === 0) return null;
    const insertedId = Number(result.lastInsertRowid);
    this.pruneExchange(input.exchange);
    return this.getById(insertedId);
  }

  count(exchange?: Exchange): number {
    if (exchange) {
      const row = this.db.prepare("SELECT COUNT(*) AS total FROM announcements WHERE exchange = ?").get(exchange) as { total: number };
      return row.total;
    }
    const row = this.db.prepare("SELECT COUNT(*) AS total FROM announcements").get() as { total: number };
    return row.total;
  }

  list(options: { exchange?: Exchange; query?: string; limit: number; offset: number }): Announcement[] {
    const conditions: string[] = [];
    const params: Record<string, unknown> = { limit: options.limit, offset: options.offset };
    if (options.exchange) {
      conditions.push("exchange = @exchange");
      params.exchange = options.exchange;
    }
    if (options.query) {
      conditions.push("(title LIKE @query OR summary LIKE @query OR content LIKE @query)");
      params.query = `%${options.query}%`;
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = this.db.prepare(`
      SELECT * FROM announcements ${where}
      ORDER BY published_at DESC LIMIT @limit OFFSET @offset
    `).all(params) as DatabaseRow[];
    return rows.map(mapRow);
  }

  getById(id: number): Announcement | null {
    const row = this.db.prepare("SELECT * FROM announcements WHERE id = ?").get(id) as DatabaseRow | undefined;
    return row ? mapRow(row) : null;
  }

  private pruneExchange(exchange: Exchange) {
    this.db.prepare(
      "DELETE FROM announcements "
      + "WHERE exchange = ? AND id NOT IN ("
      + "SELECT id FROM announcements WHERE exchange = ? "
      + "ORDER BY published_at DESC, id DESC LIMIT ?"
      + ")",
    ).run(exchange, exchange, MAX_ANNOUNCEMENTS_PER_EXCHANGE);
  }
}

interface DatabaseRow {
  id: number;
  exchange: Exchange;
  external_id: string;
  title: string;
  summary: string | null;
  content: string | null;
  category: string | null;
  source_url: string | null;
  published_at: number;
  fetched_at: number;
  language: string;
  raw_payload: string | null;
}

function mapRow(row: DatabaseRow): Announcement {
  return {
    id: row.id,
    exchange: row.exchange,
    externalId: row.external_id,
    title: row.title,
    summary: row.summary,
    content: row.content,
    category: row.category,
    sourceUrl: row.source_url,
    publishedAt: row.published_at,
    fetchedAt: row.fetched_at,
    language: row.language,
  };
}
