import type { Metadata } from "next";
import { BackLink, PageTitle } from "@/components/ui";
import { TossCheckoutPane } from "@/components/toss-checkout-pane";
import { entityId } from "@/lib/validation";
import { pageActor } from "@/services/auth";

export const metadata: Metadata = { title: "토스페이먼츠 테스트 결제", robots: { index: false, follow: false } };

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ reservation?: string }> }) {
  await pageActor("/reservations", "CUSTOMER");
  const parsed = entityId.safeParse((await searchParams).reservation);
  return <main id="main" className="narrow page">
    <BackLink href={parsed.success ? "/reservations/" + parsed.data : "/reservations"}>예약으로 돌아가기</BackLink>
    <PageTitle heading="토스페이먼츠 테스트 결제" />
    {parsed.success ? <TossCheckoutPane reservationId={parsed.data} /> :
      <p className="panel">예약을 선택한 뒤 결제를 시작해 주세요.</p>}
  </main>;
}
