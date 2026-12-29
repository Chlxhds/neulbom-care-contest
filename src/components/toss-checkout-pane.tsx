"use client";

import { useEffect, useRef, useState } from "react";
import { won } from "@/lib/display";
import { loadTossSdk, sameOriginRedirect, tossErrorText, type TossWidgets } from "@/lib/toss-sdk";
import { readCheckout, type TossCheckout } from "@/lib/toss-checkout-client";

export function TossCheckoutPane({ reservationId }: { reservationId: string }) {
  const [checkout, setCheckout] = useState<TossCheckout | null | undefined>(undefined);
  useEffect(() => { setCheckout(readCheckout(reservationId)); }, [reservationId]);

  if (checkout === undefined) return <p className="panel" role="status">결제 정보를 확인하고 있습니다.</p>;
  if (!checkout) return <p className="panel">결제 요청을 찾지 못했습니다. 예약에서 결제를 다시 시작해 주세요.</p>;
  return <TossOrder checkout={checkout} reservationId={reservationId} />;
}

function TossOrder({ checkout, reservationId }: { checkout: TossCheckout; reservationId: string }) {
  const [widgets, setWidgets] = useState<TossWidgets | null>(null);
  const [loadError, setLoadError] = useState("");
  const [requestError, setRequestError] = useState("");
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const paymentInFlight = useRef(false);

  useEffect(() => {
    let active = true;
    let methods: Awaited<ReturnType<TossWidgets["renderPaymentMethods"]>> | undefined;
    let agreement: Awaited<ReturnType<TossWidgets["renderAgreement"]>> | undefined;

    async function dispose() {
      const toDestroy = [methods, agreement];
      methods = undefined;
      agreement = undefined;
      for (const widget of toDestroy) {
        try { await widget?.destroy(); } catch { /* A removed widget needs no further cleanup. */ }
      }
    }

    async function initialize() {
      try {
        const toss = await loadTossSdk();
        if (!active) return;
        const brandpay = checkout.brandpayRedirectUrl ?
          { redirectUrl: sameOriginRedirect(checkout.brandpayRedirectUrl) } : undefined;
        const paymentWidgets = toss(checkout.clientKey).widgets({
          customerKey: checkout.customerKey,
          ...(brandpay ? { brandpay } : {}),
        });
        await paymentWidgets.setAmount({ currency: "KRW", value: checkout.amountKrw });
        if (!active) return;
        methods = await paymentWidgets.renderPaymentMethods({
          selector: "#toss-payment-methods", variantKey: checkout.variantKey ?? "DEFAULT",
        });
        if (!active) return void dispose();
        agreement = await paymentWidgets.renderAgreement({
          selector: "#toss-payment-agreement", variantKey: checkout.agreementVariantKey ?? "AGREEMENT",
        });
        if (!active) return void dispose();
        setWidgets(paymentWidgets);
      } catch (failure) {
        await dispose();
        if (active) setLoadError(tossErrorText(failure, "결제수단을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."));
      }
    }

    void initialize();
    return () => { active = false; void dispose(); };
  }, [checkout, retry]);

  async function pay() {
    if (!widgets || paymentInFlight.current) return;
    paymentInFlight.current = true;
    setRequestError("");
    setBusy(true);

    const result = new URL("/payments/result", window.location.origin);
    result.searchParams.set("reservation", reservationId);
    const failure = new URL(result);
    failure.searchParams.set("failed", "1");
    try {
      await widgets.requestPayment({
        orderId: checkout.orderId, orderName: checkout.orderName,
        successUrl: result.href, failUrl: failure.href,
      });
    } catch (error) {
      setRequestError(tossErrorText(error, "결제창을 열지 못했습니다. 결제수단과 약관을 확인한 뒤 다시 시도해 주세요."));
    } finally {
      setBusy(false);
      paymentInFlight.current = false;
    }
  }

  return <section className="panel stack-lg" aria-label="결제 주문서">
    <div className="stack">
      <p>테스트 결제에서는 실제 요금이 청구되지 않습니다.</p>
      <dl className="quote"><div className="total"><dt>{checkout.orderName}</dt><dd>{won(checkout.amountKrw)}</dd></div></dl>
    </div>
    {!widgets && !loadError && <p className="muted" role="status">결제수단을 불러오고 있습니다.</p>}
    <div style={{ colorScheme: "light" }}>
      <div id="toss-payment-methods" />
      <div id="toss-payment-agreement" />
    </div>
    {loadError && <div className="stack"><p className="alert" role="alert">{loadError}</p>
      <button className="button button-outline" type="button" onClick={() => { setLoadError(""); setRetry(retry + 1); }}>결제수단 다시 불러오기</button>
    </div>}
    {requestError && <p className="alert" role="alert">{requestError}</p>}
    <button className="button button-primary" type="button" disabled={!widgets || busy} onClick={() => void pay()}>
      {busy ? "결제창을 열고 있습니다" : won(checkout.amountKrw) + " 테스트 결제하기"}
    </button>
  </section>;
}
