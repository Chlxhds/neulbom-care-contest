"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, ApiError, errorText } from "@/lib/client-api";
import { clearCheckout } from "@/lib/toss-checkout-client";
import { entityId } from "@/lib/validation";

export type PaymentCallback = {
  paymentKey: string;
  orderId: string;
  amount: number;
  paymentType?: "NORMAL" | "BRANDPAY" | "KEYIN";
};

type Approval = { id?: string; reservationId?: string };

export function TossPaymentResult({ callback, reservationId }: { callback: PaymentCallback; reservationId?: string }) {
  const [error, setError] = useState("");
  const [signIn, setSignIn] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const request = useRef<{ attempt: number; promise: Promise<Approval> } | null>(null);

  useEffect(() => {
    let mounted = true;
    if (request.current?.attempt !== attempt) {
      request.current = { attempt, promise: api<Approval>("/api/payments/confirm", "POST", callback) };
    }
    void request.current.promise.then(approval => {
      if (!mounted) return;
      const target = entityId.safeParse(approval.id ?? approval.reservationId);
      if (!target.success) throw new ApiError("예약 화면에서 결제 상태를 확인해 주세요.");
      clearCheckout(target.data);
      window.location.replace("/reservations/" + encodeURIComponent(target.data));
    }).catch(failure => {
      if (!mounted) return;
      setSignIn(failure instanceof ApiError && failure.code === "SIGN_IN");
      setError(errorText(failure));
    });
    return () => { mounted = false; };
  }, [attempt, callback]);

  if (!error) return <p className="panel" role="status">결제 승인 결과를 확인하고 있습니다.</p>;
  return <section className="panel stack">
    <p className="alert" role="alert">{error}</p>
    {signIn ? <Link className="button button-primary" href={"/login?next=" + encodeURIComponent(reservationId ? "/reservations/" + reservationId : "/reservations")}>
      다시 로그인
    </Link> : <button className="button button-primary" type="button" onClick={() => {
      setError(""); setAttempt(attempt + 1);
    }}>결제 확인 다시 시도</button>}
  </section>;
}
