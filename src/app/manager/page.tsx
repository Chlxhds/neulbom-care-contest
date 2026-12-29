import type { Metadata } from "next";
import { PageTitle } from "@/components/ui";
import { ManagerWorkspace } from "@/components/manager-workspace";
import { AppError } from "@/lib/errors";
import { dateKey } from "@/lib/time";
import { entityId } from "@/lib/validation";
import { pageActor } from "@/services/auth";
import { managerSettlement } from "@/services/management";
import { reservationDetail, reservationList } from "@/services/reservation-read";

export const metadata: Metadata = { title: "매니저 일정", robots: { index: false, follow: false } };
export default async function Manager({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams;
  const selected = entityId.safeParse(id);
  const actor = await pageActor("/manager", "MANAGER");
  const [rows, settled] = await Promise.all([reservationList(actor), managerSettlement(actor)]);
  const selectedId = selected.success ? selected.data : rows.find(row => row.status === "IN_PROGRESS")?.id;
  let detail: Awaited<ReturnType<typeof reservationDetail>> | null = null;
  if (selectedId) {
    try { detail = await reservationDetail(actor, selectedId); }
    catch (error) { if (!(error instanceof AppError) || ![403, 404].includes(error.status)) throw error; }
  }
  return <main id="main" className="shell page">
    <PageTitle heading="매니저 워크스페이스" description={actor.name + " 매니저의 동행 일정과 기록"} />
    <ManagerWorkspace key={detail?.id ?? "no-reservation"} rows={rows} detail={detail} settled={settled} today={dateKey()} />
  </main>;
}
