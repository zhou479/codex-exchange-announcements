import assert from "node:assert/strict";
import test from "node:test";
import { OkxProvider } from "../server/providers/okx.js";

test("OKX provider normalizes the official announcement response", async () => {
  const fetcher = (async (_input: string | URL | Request, init?: RequestInit) => {
    assert.equal(new Headers(init?.headers).get("accept-language"), "zh-CN");
    return Response.json({
      code: "0",
      msg: "",
      data: [{
        totalPage: "1",
        details: [{
          annType: "announcements-new-listings",
          title: "OKX 上线 TEST",
          url: "https://www.okx.com/help/test",
          pTime: "1787203823386",
          businessPTime: "1787203800000",
        }],
      }],
    });
  }) as typeof fetch;

  const items = await new OkxProvider("zh-CN", fetcher).fetchLatest();

  assert.equal(items.length, 1);
  assert.equal(items[0]?.exchange, "okx");
  assert.equal(items[0]?.title, "OKX 上线 TEST");
  assert.equal(items[0]?.category, "announcements-new-listings");
  assert.equal(items[0]?.publishedAt, 1_787_203_823_386);
  assert.equal(items[0]?.sourceUrl, "https://www.okx.com/help/test");
  assert.equal(items[0]?.summary, null);
});
