"use client";

import Link from "next/link";
import { CalendarClock, Copy, FileText, Share2 } from "lucide-react";
import { useState } from "react";
import type { Role } from "@prisma/client";
import { api, checked, errorText } from "@/lib/client-api";
import { LANGUAGES, PAYMENT_LABEL, TRAVEL_NOTICE, won } from "@/lib/display";
import { openCheckout, type CheckoutResponse } from "@/lib/toss-checkout-client";
import { dateLabel } from "@/lib/time";
import { cancelSchema, changeSchema, reviewSchema, scheduleSchema } from "@/lib/validation";
import type { ReservationDetail } from "@/services/reservation-read";
import { Dialog } from "./dialog";
import { Notice, PageTitle, ScheduleLine, Status, Timeline } from "./ui";
import { useLive } from "./use-live";

type Cancel = { cancelFeeKrw: number; refundKrw: number };
type Change = { totalPriceKrw: number; fee: number; delta: number; updatedAt: string };
const upcoming = ["PENDING_PAYMENT", "REQUESTED", "ASSIGNED"];

export function ReportSummary({ report }: { report: NonNullable<ReservationDetail["report"]> }) {
  const items = [["다음 일정", report.nextAppointmentNote], ["약국 안내", report.pharmacyNote], ["귀가 시 확인 사항", report.safetyCheckNote]];
  return <section className="panel stack" aria-labelledby="report-title">
    <h2 id="report-title">동행 요약 리포트</h2>
    {report.expired ? <p className="muted">보관 기간이 끝났습니다.</p> : <>
      <p className="note-text">{report.summaryText}</p>
      {items.map(([label, note]) => note && <div className="report-item" key={label}><h3>{label}</h3><p className="note-text">{note}</p></div>)}
      {report.sentToGuardianAt && <p className="muted">게시일 {dateLabel(new Date(report.sentToGuardianAt))}</p>}
    </>}
    <Notice />
  </section>;
}

export function ReservationView({ detail, role, demo, today }: { detail: ReservationDetail; role: Role; demo: boolean; today: string }) {
  const base = "/api/reservations/" + detail.id;
  const { data: row, refresh, interrupted } = useLive(detail, base);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<"cancel" | "change" | null>(null);
  const [cancel, setCancel] = useState<Cancel | null>(null);
  const [cancelReason, setCancelReason] = useState(role === "ADMIN" ? "운영자 취소" : "일정 변경");
  const [visitDate, setVisitDate] = useState(detail.date);
  const [meetTime, setMeetTime] = useState(detail.meetTime);
  const [change, setChange] = useState<Change | null>(null);
  const [share, setShare] = useState("");
  const [rating, setRating] = useState(5);
  const [review, setReview] = useState("");
  const isCustomer = role === "CUSTOMER";

  async function act(fn: () => Promise<void>) {
    setError(""); setMessage(""); setBusy(true);
    try { await fn(); await refresh(); }
    catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  if (!row) return <PageTitle heading="예약을 열 수 없습니다" description="로그인 상태와 예약 열람 권한을 확인해 주세요."
    action={<Link className="button button-primary" href="/login">로그인</Link>} />;

  const mayCancel = role !== "MANAGER" && !row.paymentConfirming && !row.refundPending && upcoming.includes(row.status);
  const mayPay = isCustomer && !row.paymentConfirming &&
    (row.status === "PENDING_PAYMENT" || (row.status === "COMPLETED" && row.extraTimeFeeKrw > 0 && !row.extraPaid));
  const mayShare = isCustomer && ["REQUESTED", "ASSIGNED", "IN_PROGRESS", "COMPLETED"].includes(row.status);
  const shareWindow = new Date(row.actualEndedAt ?? row.endsAt).getTime() + 7 * 86_400_000;
  return <>
    <PageTitle heading="예약 상세" description={row.reservationCode} action={<Status value={row.status} />} />
    {interrupted && <p className="alert" role="status">연결이 불안정합니다. 다시 연결되면 진행 기록을 갱신합니다.</p>}
    {!dialog && error && <p className="alert" role="alert">{error}</p>}
    {message && <p className="success" role="status">{message}</p>}
    <div className="detail-grid">
      <div className="stack">
        <section className="panel stack" aria-labelledby="timeline-title">
          <div className="row-between"><h2 id="timeline-title">동행 타임라인</h2><span className="muted">{row.timeline.length}/6단계</span></div>
          <Timeline events={row.timeline} />
        </section>
        {row.report && <ReportSummary report={row.report} />}
        {row.status === "COMPLETED" && !row.report && <section className="panel stack"><h2>동행 요약 리포트</h2>
          <p className="muted">매니저가 요약을 작성하는 중입니다. 등록되면 여기에서 확인할 수 있어요.</p><Notice />
        </section>}
        {row.attachments.length > 0 && <section className="panel stack"><h2>만남 장소 안내 사진</h2>
          {row.attachments.map((image, index) => <a key={image.id} className="back-link" target="_blank" rel="noreferrer"
            href={base + "/attachments/" + image.id}>안내 사진 {index + 1} 보기</a>)}
        </section>}
        {row.status === "COMPLETED" && isCustomer && <section className="panel stack">
          <h2>동행 후기</h2>
          {row.review ? <><strong>별점 {row.review.rating}/5</strong><p className="note-text">{row.review.content}</p></> :
            <form className="stack" onSubmit={event => { event.preventDefault(); void act(async () => {
              await api(base + "/review", "POST", checked(reviewSchema, { rating, content: review }));
              setMessage("후기를 등록했습니다.");
            }); }}>
              <label className="field"><span>별점</span><select value={rating} onChange={event => setRating(Number(event.target.value))}>
                {[5, 4, 3, 2, 1].map(value => <option key={value} value={value}>{value}점</option>)}
              </select></label>
              <label className="field"><span>후기 내용</span><textarea value={review} onChange={event => setReview(event.target.value)}
                maxLength={700} placeholder="동행 과정에서 좋았던 점을 적어 주세요. 개인·건강 정보는 입력하지 마세요." /></label>
              <button className="button button-primary" type="submit" disabled={busy}>후기 등록</button>
            </form>}
        </section>}
      </div>
      <div className="stack">
        <section className="panel stack"><h2>{row.serviceName}</h2><ScheduleLine booking={row} />
          <dl className="quote">
            <div><dt>환자</dt><dd>{row.patientName}{row.patientAgeGroup ? " · " + row.patientAgeGroup : ""}</dd></div>
            <div><dt>보호자</dt><dd>{row.guardianName} · {row.guardianPhone}</dd></div>
            <div><dt>매니저</dt><dd>{row.managerName ?? "배정 전"}</dd></div>
            <div><dt>동행 언어</dt><dd>{LANGUAGES[row.languagePreference]}</dd></div>
          </dl>
          {row.memo && <p className="note-text"><strong>요청 사항 </strong>{row.memo}</p>}
          {row.wheelchairNeeded && <p>휠체어 이동 보조 필요</p>}
          {row.fastingCheckNeeded && <p>의료진 금식 안내 확인 요청</p>}
          {row.cancelReason && <p>취소 사유 · {row.cancelReason}</p>}
          {isCustomer && !row.paymentConfirming && !row.refundPending && upcoming.includes(row.status) && <button className="button button-outline" type="button" disabled={busy}
            onClick={() => { setDialog("change"); setChange(null); setError(""); setVisitDate(row.date); setMeetTime(row.meetTime); }}>
            <CalendarClock size={18} aria-hidden="true" />일정 변경
          </button>}
          {mayCancel && <button className="button button-danger" type="button" disabled={busy} onClick={() => {
            setDialog("cancel"); setCancel(null);
            void act(async () => setCancel(await api<Cancel>(base + "/cancel")));
          }}>예약 취소</button>}
        </section>
        <section className="panel stack"><h2>결제 내역</h2>
          <dl className="quote">
            <div><dt>동행 기본요금</dt><dd>{won(row.basePriceKrw)}</dd></div>
            <div><dt>픽업 추가요금</dt><dd>{won(row.pickupFeeKrw)}</dd></div>
            {!!row.surchargeKrw && <div><dt>할증</dt><dd>{won(row.surchargeKrw)}</dd></div>}
            {!!row.discountKrw && <div><dt>할인</dt><dd>-{won(row.discountKrw)}</dd></div>}
            {!!row.changeFeeKrw && <div><dt>일정 변경 수수료 누계</dt><dd>{won(row.changeFeeKrw)}</dd></div>}
            {!!row.cancelFeeKrw && <div><dt>취소 수수료</dt><dd>{won(row.cancelFeeKrw)}</dd></div>}
            {!!row.extraTimeFeeKrw && <div><dt>연장 요금 {row.extraPaid ? "(결제 완료)" : "(미결제)"}</dt><dd>{won(row.extraTimeFeeKrw)}</dd></div>}
            <div className="total"><dt>예약 금액</dt><dd>{won(row.totalPriceKrw)}</dd></div>
            <div><dt>{PAYMENT_LABEL[row.paymentStatus]} · 실 결제 누계</dt><dd>{won(row.paidNetKrw)}</dd></div>
          </dl>
          <p className="field-hint">{TRAVEL_NOTICE}</p>
          {row.refundPending && <p className="muted" role="status">환불 처리 결과를 확인하고 있습니다.</p>}
          {row.refundPending && role !== "MANAGER" && <button className="button button-outline" type="button" disabled={busy} onClick={() => void act(async () => {
            await api("/api/payments/recover-refund", "POST", { reservationId: row.id });
            setMessage("환불 처리 결과를 확인했습니다.");
          })}>환불 확인 다시 시도</button>}
          {row.paymentConfirming && <p className="muted" role="status">결제 승인 상태를 확인하고 있습니다.</p>}
          {row.paymentConfirming && isCustomer && <button className="button button-outline" type="button" disabled={busy} onClick={() => void act(async () => {
            await api("/api/payments/recover", "POST", { reservationId: row.id });
            setMessage("결제 상태를 확인했습니다.");
          })}>결제 확인 다시 시도</button>}
          {mayPay && <button className="button button-primary" type="button" disabled={busy} onClick={() => void act(async () => {
            const result = await api<CheckoutResponse>(base + "/pay", "POST");
            if (result.checkout) return openCheckout(row.id, result.checkout);
            setMessage("결제가 완료되었습니다.");
          })}>{row.status === "COMPLETED" ? "연장 요금 결제" : demo ? "데모 결제하기" : "결제하기"}</button>}
        </section>
        {mayShare && shareWindow > Date.now() && <section className="panel stack"><h2>가족과 진행 상황 공유</h2>
          <p className="muted">가족은 로그인 없이 진행 단계와 시각을 볼 수 있어요. 링크는 동행 종료 7일 후에 만료됩니다.</p>
          <button className="button button-outline" type="button" disabled={busy} onClick={() => void act(async () => {
            const result = await api<{ path: string }>(base + "/share", "POST");
            setShare(window.location.origin + result.path);
          })}><Share2 size={18} aria-hidden="true" />{row.shareActive ? "새 링크 만들기" : "공유 링크 만들기"}</button>
          {row.shareActive && !share && <p className="field-hint">새 링크를 만들면 전에 공유한 링크의 열람이 종료됩니다.</p>}
          {share && <>
            <input className="share-url" aria-label="가족 공유 주소" value={share} readOnly onFocus={event => event.target.select()} />
            <div className="actions">
              <button className="button button-outline" type="button" onClick={() => {
                void navigator.clipboard?.writeText(share).then(() => setMessage("공유 링크를 복사했습니다."),
                  () => setMessage("주소 칸을 선택해 링크를 복사해 주세요."));
              }}><Copy size={18} aria-hidden="true" />복사</button>
              <a className="button button-outline" href={share} target="_blank" rel="noreferrer">공유 화면 열기</a>
            </div>
          </>}
          {row.shareActive && <button className="button button-plain" type="button" disabled={busy}
            onClick={() => void act(async () => { await api(base + "/share", "DELETE"); setShare(""); setMessage("공유 링크를 종료했습니다."); })}>공유 종료</button>}
        </section>}
        {role === "MANAGER" && <Link className="button button-primary" href={"/manager?id=" + row.id}>
          <FileText size={18} aria-hidden="true" />동행 기록 화면
        </Link>}
        <Notice />
      </div>
    </div>
    {dialog && <Dialog title={dialog === "cancel" ? "예약 취소 확인" : "동행 일정 변경"} onClose={() => !busy && setDialog(null)}>
      {dialog === "cancel" ? <>
        <label className="field"><span>취소 사유</span><select value={cancelReason} onChange={event => setCancelReason(event.target.value)}>
          {(role === "ADMIN" ? ["운영자 취소", "매니저 사정", "기타"] : ["일정 변경", "예약 불필요", "기타"]).map(reason =>
            <option key={reason} value={reason}>{reason}</option>)}
        </select></label>
        {cancel && <dl className="quote"><div><dt>취소 수수료</dt><dd>{won(cancel.cancelFeeKrw)}</dd></div>
          <div className="total"><dt>예상 환불</dt><dd>{won(cancel.refundKrw)}</dd></div></dl>}
        {error && <p className="alert" role="alert">{error}</p>}
        <div className="actions">
          <button className="button button-outline" type="button" disabled={busy} onClick={() => setDialog(null)}>예약 유지</button>
          <button className="button button-danger" type="button" disabled={busy || !cancel} onClick={() => void act(async () => {
            if (!cancel) return;
            await api(base + "/cancel", "POST", checked(cancelSchema, { reason: cancelReason, expectedFeeKrw: cancel.cancelFeeKrw }));
            setShare(""); setDialog(null); setMessage("예약을 취소했습니다.");
          })}>취소 확정</button>
        </div>
      </> : <form className="stack" onSubmit={event => { event.preventDefault(); void act(async () => {
        setChange(await api<Change>(base + "/change-quote", "POST", checked(scheduleSchema, { visitDate, meetTime })));
      }); }}>
        <label className="field"><span>새 방문 날짜</span><input type="date" min={today} value={visitDate}
          onChange={event => { setVisitDate(event.target.value); setChange(null); }} /></label>
        <label className="field"><span>새 만남 시간</span><input type="time" value={meetTime}
          onChange={event => { setMeetTime(event.target.value); setChange(null); }} /></label>
        <p className="field-hint">일정이 바뀌면 매니저를 다시 배정합니다.</p>
        {change && <dl className="quote">
          <div><dt>새 예약 요금</dt><dd>{won(change.totalPriceKrw)}</dd></div>
          <div><dt>변경 수수료</dt><dd>{won(change.fee)}</dd></div>
          <div className="total"><dt>{change.delta < 0 ? "예상 환불" : "추가 결제"}</dt><dd>{won(Math.abs(change.delta))}</dd></div>
        </dl>}
        {error && <p className="alert" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="button button-outline" disabled={busy} onClick={() => setDialog(null)}>닫기</button>
          {change ? <button type="button" className="button button-primary" disabled={busy} onClick={() => void act(async () => {
            const result = await api<CheckoutResponse>(base, "PATCH", checked(changeSchema, {
              visitDate, meetTime, confirmed: true, expectedDeltaKrw: change.delta, expectedUpdatedAt: change.updatedAt,
            }));
            if (result.checkout) return openCheckout(row.id, result.checkout);
            setDialog(null); setMessage("동행 일정을 변경했습니다.");
          })}>변경 확정</button> : <button type="submit" className="button button-primary" disabled={busy}>변경 요금 확인</button>}
        </div>
      </form>}
    </Dialog>}
  </>;
}

