import "server-only";
import { z } from "zod";

export const genRankCategory = "https://www.genrank.com/ko-kr/c/software-health-telemedicine";
const category = "categories/software-health-telemedicine";
const api = "https://www.genrank.com/api/v2/";
const refreshSeconds = 6 * 60 * 60;

const rankingsShape = z.object({
  week_start: z.iso.date(),
  previous_week: z.iso.date().nullish(),
  total: z.number().int().nonnegative(),
  rankings: z.array(z.object({
    id: z.string().min(1), name: z.string().min(1), rank: z.number().int().positive(),
    score: z.number(), previous_rank: z.number().int().positive().nullish(),
  })),
});

const questionsShape = z.object({
  questions: z.array(z.object({
    slug: z.string().min(1), text: z.string().min(1), status: z.string(),
    gate: z.object({ published: z.boolean() }).nullish(),
  })),
});

const resultsShape = z.object({
  results: z.array(z.object({
    question: z.object({ slug: z.string() }),
    week_start: z.iso.date(),
    models: z.array(z.object({ model_id: z.string(), name: z.string().min(1) })),
    responses: z.array(z.object({
      model_id: z.string(), week_start: z.iso.date().nullish(), status: z.string(),
      entities: z.array(z.object({ id: z.string(), role: z.string().nullish() })).nullish(),
    })),
  })),
});

export type RankedApp = {
  id: string; name: string; rank: number; score: number; previousRank: number | null;
};

export type GenRankQuestion = {
  slug: string; title: string; label: string; week: string;
  models: { id: string; name: string; replies: number; mentions: Record<string, number> }[];
};

export type GenRankData = {
  week: string; previousWeek: string | null; total: number;
  rankings: RankedApp[]; questions: GenRankQuestion[];
};

function questionLabel(text: string) {
  if (/소아과|어린이/.test(text)) return "아이 소아과 접수";
  if (/주말|야간|밤/.test(text)) return "야간·주말";
  if (/리뷰|후기/.test(text)) return "병원 리뷰";
  if (/예약|접수/.test(text)) return "진료 예약·접수";
  if (/비대면/.test(text)) return "비대면 진료";
  return text;
}

async function getJson(path: string, key: string, params: Record<string, string>) {
  const url = new URL(path, api);
  url.search = new URLSearchParams({ language: "ko", ...params }).toString();
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
    redirect: "error",
    cache: "force-cache",
    next: { revalidate: refreshSeconds },
    signal: AbortSignal.timeout(7500),
  });
  if (!response.ok) throw new Error(`GenRank HTTP ${response.status}`);
  return response.json();
}

async function loadData(key: string): Promise<GenRankData> {
  const [rankingJson, questionJson] = await Promise.all([
    getJson(`${category}/rankings`, key, { limit: "10" }),
    getJson(`${category}/questions`, key, { limit: "30" }),
  ]);
  const ranking = rankingsShape.parse(rankingJson);
  const questions = questionsShape.parse(questionJson).questions
    .filter(question => question.status === "active" && question.gate?.published !== false)
    .slice(0, 8);
  const data: GenRankData = {
    week: ranking.week_start, previousWeek: ranking.previous_week ?? null, total: ranking.total,
    rankings: ranking.rankings.map(app => ({
      id: app.id, name: app.name, rank: app.rank, score: app.score, previousRank: app.previous_rank ?? null,
    })),
    questions: [],
  };
  if (!data.rankings.length || !questions.length) return data;

  const results = resultsShape.parse(await getJson("questions/results", key, {
    slugs: questions.map(question => question.slug).join(","),
  }));
  const bySlug = new Map(results.results.map(result => [result.question.slug, result]));
  const rankedIds = new Set(data.rankings.map(app => app.id));
  for (const question of questions) {
    const result = bySlug.get(question.slug);
    if (!result) continue;
    const measured = result.responses.filter(response => response.status === "ok" &&
      (!response.week_start || response.week_start === result.week_start));
    const models = result.models.map(model => {
      const replies = measured.filter(response => response.model_id === model.model_id);
      const mentions = new Map<string, number>();
      for (const reply of replies) {
        const ids = new Set((reply.entities ?? []).filter(entity =>
          (!entity.role || entity.role === "answer") && rankedIds.has(entity.id)).map(entity => entity.id));
        for (const id of ids) mentions.set(id, (mentions.get(id) ?? 0) + 1);
      }
      return { id: model.model_id, name: model.name, replies: replies.length, mentions: Object.fromEntries(mentions) };
    });
    if (models.some(model => model.replies > 0)) data.questions.push({
      slug: question.slug, title: question.text, label: questionLabel(question.text), week: result.week_start, models,
    });
  }
  return data;
}

type CachedData = { data: GenRankData | null; stale: boolean };
let lastGood: GenRankData | null = null;
let checkedUntil = 0;
let inFlight: Promise<CachedData> | null = null;
let stale = false;

export function getGenRankData(): Promise<CachedData> {
  const key = process.env.GENRANK_API_KEY?.trim();
  if (!key) return Promise.resolve({ data: null, stale: false });
  if (Date.now() < checkedUntil) return Promise.resolve({ data: lastGood, stale });
  if (!inFlight) {
    inFlight = loadData(key).then(data => {
      lastGood = data;
      stale = false;
      checkedUntil = Date.now() + 20 * 60_000;
      return { data, stale };
    }).catch(error => {
      const reason = error instanceof Error ? error.message.match(/^GenRank HTTP \d{3}$/)?.[0] : undefined;
      console.warn(reason ?? "GenRank data could not be loaded");
      checkedUntil = Date.now() + 60_000;
      stale = true;
      return { data: lastGood, stale };
    }).finally(() => { inFlight = null; });
  }
  return inFlight;
}
