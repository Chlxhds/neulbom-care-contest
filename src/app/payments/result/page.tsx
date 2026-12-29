import type { Metadata } from "next";
import { BackLink, PageTitle } from "@/components/ui";
import { TossPaymentResult, type PaymentCallback } from "@/components/toss-payment-result";
import { entityId } from "@/lib/validation";

export const metadata: Metadata = { title: "결제 상태 확인", robots: { index: false, follow: false } };

export default async function ResultPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { reservation, failed, code, paymentKey, orderId, amount, paymentType } = await searchParams;
  const id = entityId.safeParse(reservation);
  const callback: PaymentCallback | null =
    failed !== "1" && typeof paymentKey === "string" && paymentKey.length > 0 && paymentKey.length <= 200 &&
    typeof orderId === "string" && /^[a-zA-Z0-9_=-]{10,64}$/.test(orderId) &&
    typeof amount === "string" && /^[1-9]\d{0,8}$/.test(amount) &&
    (paymentType === undefined || paymentType === "NORMAL" || paymentType === "BRANDPAY" || paymentType === "KEYIN") ?
      { paymentKey, orderId, amount: Number(amount), paymentType } : null;
  const back = id.success ? "/reservations/" + id.data : "/reservations";

  return <main id="main" className="narrow page">
    <BackLink href={back}>예약으로 돌아가기</BackLink>
    <PageTitle heading="결제 상태 확인" />
    {callback ? <TossPaymentResult callback={callback} reservationId={id.success ? id.data : undefined} /> :
      <p className="panel" role="status">
        {code === "PAY_PROCESS_CANCELED" || code === "USER_CANCEL"
          ? "결제를 취소했습니다. 예약 화면에서 다시 결제할 수 있습니다."
          : "결제 인증을 완료하지 못했습니다. 예약 화면에서 결제 상태를 확인해 주세요."}
      </p>}
  </main>;
}
