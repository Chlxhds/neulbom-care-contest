"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Smartphone } from "lucide-react";
import { api, checked, errorText } from "@/lib/client-api";
import { DEMO_ACCOUNTS } from "@/lib/display";
import { otpSchema, phoneSchema } from "@/lib/validation";

type Role = "CUSTOMER" | "MANAGER" | "ADMIN";
function destination(role: Role, next?: string) {
  if (role === "MANAGER") return "/manager";
  if (role === "ADMIN") return "/admin";
  if (next && /^\/(?:book(?:\?course=[a-z0-9-]+)?|reservations(?:\/[a-z0-9-]+)?)$/i.test(next)) return next;
  return "/reservations";
}

export function PublicTestLogin({ next }: { next?: string }) {
  const router = useRouter();
  const [invite, setInvite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const fragment = window.location.hash.slice(1);
    if (!/^[A-Za-z0-9_-]{32,64}$/.test(fragment)) return;
    setInvite(fragment);
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  }, []);

  return <form className="panel stack" onSubmit={async event => {
    event.preventDefault();
    if (busy) return;
    setError(""); setBusy(true);
    try {
      await api("/api/auth/test", "POST", { invite: invite.trim() });
      router.replace(destination("CUSTOMER", next ?? "/book"));
      router.refresh();
    } catch (failure) { setError(errorText(failure)); setBusy(false); }
  }}>
    <label className="field"><span>테스트 초대 코드</span><input type="password" autoComplete="off" value={invite}
      onChange={event => setInvite(event.target.value)} maxLength={64} required /></label>
    {error && <p className="alert" role="alert">{error}</p>}
    <button className="button button-primary" type="submit" disabled={busy || !invite}>{busy ? "입장 중" : "테스트 입장"}</button>
  </form>;
}

export function LoginForm({ next, demo, defaultOtp }: { next?: string; demo: boolean; defaultOtp: boolean }) {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function request() {
    setError(""); setBusy(true);
    try {
      const input = checked(phoneSchema, { phone });
      await api("/api/auth/request-otp", "POST", input);
      setSentTo(input.phone); setCode("");
    } catch (failure) { setError(errorText(failure)); } finally { setBusy(false); }
  }

  return <div className="stack">
    {demo && <section className="demo-box">
      <strong>로컬 데모 계정</strong>
      <p className="field-hint">{defaultOtp ? "역할을 선택하고 인증번호 123456을 입력하세요." : "역할을 선택하고 환경에 설정된 인증번호를 입력하세요."}</p>
      <div className="actions">{DEMO_ACCOUNTS.map(account => <button key={account.role} className="button button-outline button-small" type="button"
        disabled={busy} onClick={() => { setPhone(account.display); setSentTo(""); setError(""); }}>{account.label}</button>)}</div>
    </section>}
    <form className="panel stack" onSubmit={async event => {
      event.preventDefault();
      if (!sentTo) { await request(); return; }
      setError(""); setBusy(true);
      try {
        const input = checked(otpSchema, { phone: sentTo, code });
        const response = await api<{ role: Role }>("/api/auth/verify-otp", "POST", input);
        router.replace(destination(response.role, next));
        router.refresh();
      } catch (failure) { setError(errorText(failure)); setBusy(false); }
    }}>
      <label className="field"><span>휴대전화 번호</span><input type="tel" inputMode="tel" autoComplete="tel-national"
        value={phone} onChange={event => { setPhone(event.target.value); setSentTo(""); }} placeholder="010-0000-0000" required /></label>
      {sentTo && <>
        <p className="success" role="status">{demo ? "로컬 인증이 준비되었습니다. 5분 안에 인증번호를 입력해 주세요." : "인증번호를 보냈습니다. 5분 안에 입력해 주세요."}</p>
        <label className="field"><span>인증번호</span><input value={code} onChange={event => setCode(event.target.value)}
          inputMode="numeric" autoComplete="one-time-code" maxLength={6} required /></label>
      </>}
      {error && <p className="alert" role="alert">{error}</p>}
      <button className="button button-primary" type="submit" disabled={busy}>
        {sentTo ? <ArrowRight size={18} aria-hidden="true" /> : <Smartphone size={18} aria-hidden="true" />}
        {busy ? "확인 중" : sentTo ? "로그인" : "인증번호 받기"}
      </button>
      {sentTo && <button type="button" className="button button-plain" onClick={request} disabled={busy}>인증번호 다시 받기</button>}
    </form>
    <Link className="back-link" href="/">늘봄 케어 동행 홈</Link>
  </div>;
}
