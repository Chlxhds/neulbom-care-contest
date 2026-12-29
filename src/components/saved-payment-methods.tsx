"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client-api";
import { loadTossSdk, sameOriginRedirect, tossErrorText, type TossBrandPay } from "@/lib/toss-sdk";

type BrandPayConfig = { clientKey: string; customerKey: string; redirectUrl: string };

export function SavedPaymentMethods() {
  const [brandPay, setBrandPay] = useState<TossBrandPay | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const inFlight = useRef(false);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const { clientKey, customerKey, redirectUrl } = await api<BrandPayConfig>("/api/payments/brandpay/config");
        const sdk = await loadTossSdk();
        if (!active) return;
        setBrandPay(sdk(clientKey).brandpay({ customerKey, redirectUrl: sameOriginRedirect(redirectUrl) }));
      } catch (failure) {
        if (active) setError(tossErrorText(failure, "결제수단 관리 화면을 사용할 수 없습니다."));
      }
    }
    void initialize();
    return () => { active = false; };
  }, [attempt]);

  async function show(action: "addPaymentMethod" | "openSettings") {
    if (!brandPay || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await brandPay[action]();
      setNotice("등록된 결제수단은 관리 화면에서 확인할 수 있습니다.");
    } catch (failure) {
      setError(tossErrorText(failure, "브랜드페이 화면을 열지 못했습니다. 잠시 후 다시 시도해 주세요."));
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  return <section className="panel stack" aria-label="브랜드페이 결제수단">
    <p>토스페이먼츠 화면에서 카드나 계좌를 등록할 수 있습니다.</p>
    {!brandPay && !error && <p className="muted" role="status">결제수단 관리 화면을 불러오고 있습니다.</p>}
    {error && <p className="alert" role="alert">{error}</p>}
    {notice && <p className="success" role="status">{notice}</p>}
    {brandPay ? <div className="actions">
      <button className="button button-primary" type="button" disabled={busy} onClick={() => void show("addPaymentMethod")}>카드·계좌 등록</button>
      <button className="button button-outline" type="button" disabled={busy} onClick={() => void show("openSettings")}>등록한 결제수단 관리</button>
    </div> : error && <button className="button button-outline" type="button" onClick={() => {
      setError(""); setAttempt(attempt + 1);
    }}>다시 불러오기</button>}
  </section>;
}
