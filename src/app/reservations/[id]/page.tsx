import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppError } from "@/lib/errors";
import { isDemo } from "@/lib/security";
import { dateKey } from "@/lib/time";
import { entityId } from "@/lib/validation";
import { BackLink, PageTitle } from "@/components/ui";
import { ReservationView } from "@/components/reservation-view";
import { homeForRole, pageActor } from "@/services/auth";
import { reservationDetail } from "@/services/reservation-read";

export const metadata: Metadata = { title: "예약 상세", robots: { index: false, follow: false } };
export default async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!entityId.safeParse(id).success) notFound();
  const actor = await pageActor("/reservations/" + id);
  try {
    const detail = await reservationDetail(actor, id);
    return <main id="main" className="shell page">
      <BackLink href={homeForRole(actor.role)}>{actor.role === "CUSTOMER" ? "내 예약" : "워크스페이스"}</BackLink>
      <ReservationView key={id} detail={detail} role={actor.role} demo={isDemo() && process.env.PAYMENT_PROVIDER === "mock"} today={dateKey()} />
    </main>;
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    if (error.status === 404) notFound();
    return <main id="main" className="shell page"><PageTitle heading="예약을 열 수 없습니다" description={error.message} />
      <BackLink href={homeForRole(actor.role)}>목록으로 돌아가기</BackLink></main>;
  }
}
