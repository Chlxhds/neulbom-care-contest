import type { Metadata } from "next";
import { AdminWorkspace } from "@/components/admin-workspace";
import { PageTitle } from "@/components/ui";
import { pageActor } from "@/services/auth";
import { adminOverview } from "@/services/management";
import { reservationList } from "@/services/reservation-read";

export const metadata: Metadata = { title: "운영 대시보드", robots: { index: false, follow: false } };
export default async function Admin() {
  const actor = await pageActor("/admin", "ADMIN");
  const [overview, rows] = await Promise.all([adminOverview(actor), reservationList(actor)]);
  return <main id="main" className="shell page">
    <PageTitle heading="운영 대시보드" description="예약 배정, 동행 일정, 매니저 승인과 매출을 확인하세요." />
    <AdminWorkspace overview={overview} rows={rows} />
  </main>;
}
