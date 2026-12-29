import type { Metadata } from "next";
import { BackLink, PageTitle } from "@/components/ui";
import { SavedPaymentMethods } from "@/components/saved-payment-methods";
import { pageActor } from "@/services/auth";

export const metadata: Metadata = { title: "결제수단 관리", robots: { index: false, follow: false } };

export default async function PaymentMethodsPage() {
  await pageActor("/reservations", "CUSTOMER");
  return <main id="main" className="narrow page">
    <BackLink href="/reservations">내 예약으로 돌아가기</BackLink>
    <PageTitle heading="결제수단 관리" description="토스페이먼츠 브랜드페이에서 카드와 계좌를 등록하고 관리할 수 있습니다." />
    <SavedPaymentMethods />
  </main>;
}
