import type { Metadata } from "next";
import Link from "next/link";
import { CalendarPlus } from "lucide-react";
import { ReservationList } from "@/components/reservation-list";
import { Notice, PageTitle } from "@/components/ui";
import { pageActor } from "@/services/auth";
import { reservationList } from "@/services/reservation-read";

export const metadata: Metadata = { title: "내 예약" };
export default async function Reservations() {
  const actor = await pageActor("/reservations", "CUSTOMER");
  const rows = await reservationList(actor);
  const brandPayEnabled = process.env.PAYMENT_PROVIDER === "toss" && process.env.TOSS_BRANDPAY_ENABLED === "true";
  return <main id="main" className="page shell stack">
    <PageTitle heading="내 예약" description="예약 일정과 가족의 동행 진행 상황을 확인할 수 있어요."
      action={<div className="actions">
        {brandPayEnabled && <Link className="button button-outline" href="/payment-methods">결제수단 관리</Link>}
        <Link className="button button-primary" href="/book"><CalendarPlus size={19} aria-hidden="true" />동행 예약하기</Link>
      </div>} />
    <ReservationList rows={rows} />
    <Notice />
  </main>;
}
