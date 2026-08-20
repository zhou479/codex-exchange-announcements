import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { AnnouncementRepository } from "../server/database.js";

test("announcement repository deduplicates exchange external ids", () => {
  const directory = mkdtempSync(join(tmpdir(), "exchange-announcements-"));
  try {
    const repository = new AnnouncementRepository(join(directory, "test.sqlite"));
    const input = {
      exchange: "bybit" as const,
      externalId: "announcement-1",
      title: "New listing",
      summary: "A test announcement",
      content: null,
      category: "listing",
      sourceUrl: "https://example.com/announcement-1",
      publishedAt: 1_700_000_000_000,
      language: "en-US",
    };

    const first = repository.insert(input);
    const duplicate = repository.insert(input);

    assert.ok(first);
    assert.equal(duplicate, null);
    assert.equal(repository.count("bybit"), 1);
    assert.equal(repository.list({ exchange: "bybit", query: "listing", limit: 10, offset: 0 })[0]?.title, "New listing");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
