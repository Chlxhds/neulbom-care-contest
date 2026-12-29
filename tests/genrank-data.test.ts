import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const week = "2026-12-27";
const replies = [
  { model_id: "a", status: "ok", week_start: week, entities: [{ id: "1" }, { id: "1" }, { id: "2" }] },
  { model_id: "a", status: "ok", week_start: week, entities: [{ id: "2", role: "other" }] },
  { model_id: "a", status: "failed", week_start: week, entities: [{ id: "1" }] },
  { model_id: "a", status: "ok", week_start: "2026-12-20", entities: [{ id: "2" }] },
  { model_id: "b", status: "empty", week_start: week, entities: null },
];

function fakeResponse(url: URL) {
  if (url.pathname.endsWith("/rankings")) return Response.json({ week_start: week, previous_week: null, total: 2, rankings: [
    { id: "1", name: "예시 앱 하나", rank: 1, score: 10.25, previous_rank: 2 },
    { id: "2", name: "예시 앱 둘", rank: 2, score: 8.5, previous_rank: null },
  ] });
  if (url.pathname.endsWith("/questions")) return Response.json({ questions: [
    { slug: "booking", text: "병원 진료 예약이나 접수 앱 추천해 줘", status: "active", gate: { published: true } },
    { slug: "hidden", text: "아직 발행 전인 질문", status: "active", gate: { published: false } },
  ] });
  if (url.pathname.endsWith("/results")) return Response.json({ results: [{
    question: { slug: "booking" }, week_start: week, responses: replies,
    models: [{ model_id: "a", name: "예시 모델 A" }, { model_id: "b", name: "예시 모델 B" }],
  }] });
  throw new Error("Unexpected GenRank route");
}

describe("GenRank contest data", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("loads only Korean published questions and counts a brand at most once per eligible reply", async () => {
    const fetcher = vi.fn(async (url: URL, _init: RequestInit) => fakeResponse(url));
    vi.stubGlobal("fetch", fetcher);
    vi.stubEnv("GENRANK_API_KEY", "grk_example_test_only");
    const { getGenRankData } = await import("@/lib/genrank-data");
    const [first, simultaneous] = await Promise.all([getGenRankData(), getGenRankData()]);
    expect(first).toEqual(simultaneous);
    expect(first.data?.rankings[0]).toMatchObject({ rank: 1, score: 10.25, previousRank: 2 });
    expect(first.data?.questions[0]).toMatchObject({ label: "진료 예약·접수", models: [
      { replies: 2, mentions: { "1": 1, "2": 1 } }, { replies: 0, mentions: {} },
    ] });
    expect(fetcher).toHaveBeenCalledTimes(3);
    for (const [url, init] of fetcher.mock.calls) {
      expect(url.origin).toBe("https://www.genrank.com");
      expect(url.searchParams.get("language")).toBe("ko");
      expect(new Headers(init.headers).get("Authorization")).toBe("Bearer grk_example_test_only");
    }
    expect(fetcher.mock.calls[2][0].searchParams.get("slugs")).toBe("booking");
  });

  it("does not call the provider until a key is configured", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    vi.stubEnv("GENRANK_API_KEY", "");
    const { getGenRankData } = await import("@/lib/genrank-data");
    expect(await getGenRankData()).toEqual({ data: null, stale: false });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
