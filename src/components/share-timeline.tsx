"use client";
import { Status, Timeline } from "./ui";
import { useLive } from "./use-live";
import type { SharedTimeline } from "@/services/sharing";

export function ShareTimeline({ token, initial }: { token: string; initial: SharedTimeline }) {
  const { data, interrupted } = useLive(initial, "/api/share/" + encodeURIComponent(token));
  if (!data) return <p className="alert" role="status">링크가 만료되었거나 공유가 종료되었습니다.</p>;
  return <section className="panel stack">
    <div className="row-between"><h2>동행 진행</h2><Status value={data.status} /></div>
    {interrupted && <p className="alert" role="status">연결이 불안정합니다. 잠시 후 다시 확인해 주세요.</p>}
    <Timeline events={data.timeline} />
  </section>;
}
