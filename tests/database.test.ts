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

test("announcement repository keeps only the latest 20 items per exchange", () => {
  const directory = mkdtempSync(join(tmpdir(), "exchange-announcements-limit-"));
  try {
    const repository = new AnnouncementRepository(join(directory, "test.sqlite"));
    const baseTimestamp = 1_700_000_000_000;

    for (let index = 0; index < 25; index++) {
      repository.insert({
        exchange: "bybit",
        externalId: "bybit-" + index,
        title: "Bybit announcement " + index,
        summary: null,
        content: null,
        category: null,
        sourceUrl: null,
        publishedAt: baseTimestamp + index,
        language: "en-US",
      });
    }

    repository.insert({
      exchange: "okx",
      externalId: "okx-1",
      title: "OKX announcement",
      summary: null,
      content: null,
      category: null,
      sourceUrl: null,
      publishedAt: baseTimestamp,
      language: "en-US",
    });

    const bybitItems = repository.list({ exchange: "bybit", limit: 100, offset: 0 });
    assert.equal(repository.count("bybit"), 20);
    assert.equal(repository.count("okx"), 1);
    assert.equal(bybitItems[0]?.externalId, "bybit-24");
    assert.equal(bybitItems.at(-1)?.externalId, "bybit-5");

    const stale = repository.insert({
      exchange: "bybit",
      externalId: "bybit-stale",
      title: "Stale announcement",
      summary: null,
      content: null,
      category: null,
      sourceUrl: null,
      publishedAt: baseTimestamp - 1,
      language: "en-US",
    });
    assert.equal(stale, null);
    assert.equal(repository.count("bybit"), 20);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
