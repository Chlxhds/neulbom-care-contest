"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Camera, Check, FileText } from "lucide-react";
import { api, ApiError, checked, errorText } from "@/lib/client-api";
import { won } from "@/lib/display";
import { STEPS } from "@/lib/steps";
import { dateLabel } from "@/lib/time";
import { attachmentSchema, reportSchema, responseSchema, timelineSchema } from "@/lib/validation";
import type { SettlementRows } from "@/services/management";
import type { ReservationCard, ReservationDetail } from "@/services/reservation-read";
import { Dialog } from "./dialog";
import { Notice, ScheduleLine, Status, Timeline } from "./ui";
import { useLive } from "./use-live";

type ReportInput = { summaryText: string; nextAppointmentNote: string; pharmacyNote: string; safetyCheckNote: string };

function readImage(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new ApiError("사진을 열 수 없습니다."));
    reader.readAsDataURL(file);
  });
}

export function ManagerWorkspace({ rows, detail, settled, today }: {
  rows: ReservationCard[]; detail: ReservationDetail | null; settled: SettlementRows; today: string;
}) {
  const router = useRouter();
  const base = detail ? "/api/reservations/" + detail.id : null;
  const { data: booking, refresh } = useLive(detail, base);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [acknowledged, setAcknowledged] = useState(false);
  const [decline, setDecline] = useState(false);
  const [report, setReport] = useState<ReportInput>({
    summaryText: detail?.report?.summaryText ?? "", nextAppointmentNote: detail?.report?.nextAppointmentNote ?? "",
    pharmacyNote: detail?.report?.pharmacyNote ?? "", safetyCheckNote: detail?.report?.safetyCheckNote ?? "",
  });
  const [file, setFile] = useState<File | null>(null);
  const [safeFile, setSafeFile] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const reportRef = useRef<HTMLHeadingElement>(null);
  const jump = useRef(false);
  const status = booking?.status;
  useEffect(() => {
    if (jump.current && status === "COMPLETED") {
      jump.current = false;
      reportRef.current?.focus();
      reportRef.current?.scrollIntoView({ block: "center" });
    }
  }, [status]);

  async function act(fn: () => Promise<void>, refreshRoute = true) {
    setBusy(true); setError(""); setMessage("");
    try { await fn(); await refresh(); if (refreshRoute) router.refresh(); }
    catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }
  async function sendReport(confirmedWarnings?: string[]) {
    if (!base) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await api(base + "/report", "PUT", checked(reportSchema, { ...report, confirmedWarnings }));
      setWarnings([]); setMessage("동행 요약 리포트를 게시했습니다.");
      await refresh();
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === "REPORT_WARNINGS") {
        setWarnings(failure.warnings); setAcknowledged(false);
      } else setError(errorText(failure));
    } finally { setBusy(false); }
  }
  const next = booking ? STEPS[booking.timeline.length] : undefined;
  const canRecord = booking?.accepted && ["ASSIGNED", "IN_PROGRESS"].includes(booking.status);
  const activeRows = rows.filter(row => ["ASSIGNED", "IN_PROGRESS"].includes(row.status));
  const todayRows = activeRows.filter(row => row.date === today);
  const upcoming = activeRows.filter(row => row.date !== today);
  const renderRows = (list: ReservationCard[]) => <ul className="ops-list">{list.map(row => <li key={row.id}>
    <div className="row-between"><strong>{row.serviceName}</strong><Status value={row.status} /></div>
    <p className="muted">{dateLabel(row.date)} {row.meetTime} · {row.patientName}</p>
    <p className="muted">{row.pickupName}</p>
    <Link className="back-link" href={"/manager?id=" + row.id} aria-label={"동행 기록 " + row.reservationCode}>
      동행 기록 <ArrowRight size={17} aria-hidden="true" />
    </Link>
  </li>)}</ul>;
  return <div className="stack">
    <div className="detail-grid">
      <div className="stack">
        <section className="panel stack"><h2>오늘의 배정</h2>{todayRows.length ? renderRows(todayRows) : <p className="muted">오늘 배정된 동행이 없습니다.</p>}</section>
        <section className="panel stack"><h2>다른 날짜 배정</h2>{upcoming.length ? renderRows(upcoming) : <p className="muted">다른 날짜의 배정 일정이 없습니다.</p>}</section>
        <section className="panel stack"><h2>정산 내역</h2><p className="field-hint">완료 건의 동행료와 결제된 연장료를 확인할 수 있습니다. 지급 상태는 운영팀에 확인해 주세요.</p>
          {settled.length ? <ul className="ops-list">{settled.map(row => <li key={row.id}>
            <div className="row-between"><span>{dateLabel(row.date)}</span><strong className="mono">{won(row.serviceKrw + row.paidOvertimeKrw)}</strong></div>
            <Link className="back-link" href={"/manager?id=" + row.id}>요약 기록 보기 <span className="mono">{row.reservationCode}</span></Link>
          </li>)}</ul> : <p className="muted">완료된 동행이 없습니다.</p>}
        </section>
      </div>
      {booking && base ? <div className="stack">
        <section className="panel stack">
          <div className="row-between"><h2>{booking.serviceName}</h2><Status value={booking.status} /></div>
          <Link className="back-link" href={"/reservations/" + booking.id}>{booking.reservationCode} 상세 <ArrowRight size={16} aria-hidden="true" /></Link>
          <ScheduleLine booking={booking} /><p>환자 {booking.patientName} · 보호자 {booking.guardianName}</p>
          {booking.memo && <p className="note-text"><strong>동행 요청 </strong>{booking.memo}</p>}
          {booking.wheelchairNeeded && <p>휠체어 이동 보조 필요</p>}
          {booking.fastingCheckNeeded && <p>의료진 금식 안내 확인 요청</p>}
          {booking.status === "ASSIGNED" && !booking.accepted && <div className="actions">
            <button type="button" className="button button-primary" disabled={busy} onClick={() => void act(async () => {
              await api(base + "/response", "POST", checked(responseSchema, { accept: true }));
              setMessage("배정을 수락했습니다.");
            })}>배정 수락</button>
            <button type="button" className="button button-outline" disabled={busy} onClick={() => setDecline(true)}>배정 거절</button>
          </div>}
        </section>
        {message && <p className="success" role="status">{message}</p>}
        {error && !warnings.length && !decline && <p className="alert" role="alert">{error}</p>}
        <section className="panel stack">
          <h2>동행 단계 기록</h2><Timeline events={booking.timeline} />
          {canRecord && next && <form className="stack" onSubmit={event => {
            event.preventDefault();
            void act(async () => {
              if (next.key === "ESCORT_DONE") jump.current = true;
              await api(base + "/timeline", "POST", checked(timelineSchema, { stepKey: next.key, note }));
              setNote("");
              setMessage(next.key === "ESCORT_DONE" ? "동행을 마쳤습니다. 아래에서 요약을 작성해 주세요." : next.title + " 기록을 저장했습니다.");
            });
          }}>
            <label className="field"><span>진행 메모 (선택)</span><textarea value={note} maxLength={400}
              onChange={event => setNote(event.target.value)} placeholder="동행과 안내 사실을 간단히 적어 주세요." /></label>
            <button type="submit" className="button button-primary full" disabled={busy}><Check size={19} aria-hidden="true" />{next.title} 기록</button>
          </form>}
        </section>
        {canRecord && <section className="panel stack"><h2>만남 장소 안내 사진</h2>
          <p className="field-hint">길 안내 사진만 올려 주세요. 사진은 7일 동안 보관합니다.</p>
          <form className="stack" ref={formRef} onSubmit={event => {
            event.preventDefault();
            void act(async () => {
              if (!file) throw new ApiError("올릴 안내 사진을 선택해 주세요.");
              if (file.size > 700_000) throw new ApiError("700KB 이하의 사진을 선택해 주세요.");
              const base64 = await readImage(file);
              await api(base + "/attachments", "POST", checked(attachmentSchema, {
                contentType: file.type, base64, nonSensitiveConfirmed: safeFile,
              }));
              setFile(null); setSafeFile(false); formRef.current?.reset(); setMessage("안내 사진을 올렸습니다.");
            });
          }}>
            <label className="field"><span>안내 사진 (700KB 이하)</span><input type="file" accept="image/jpeg,image/png,image/webp"
              onChange={event => setFile(event.target.files?.[0] ?? null)} /></label>
            <label className="check"><input type="checkbox" checked={safeFile} onChange={event => setSafeFile(event.target.checked)} />
              얼굴, 진료 자료, 처방전, 연락처가 사진에 없음을 확인했습니다.</label>
            <button className="button button-outline" type="submit" disabled={busy}><Camera size={18} aria-hidden="true" />사진 올리기</button>
          </form>
          {booking.attachments.map((item, index) => <div className="row-between" key={item.id}>
            <a className="back-link" href={base + "/attachments/" + item.id} target="_blank" rel="noreferrer">안내 사진 {index + 1}</a>
            <button type="button" className="button button-plain" disabled={busy} onClick={() => void act(async () => {
              await api(base + "/attachments/" + item.id, "DELETE"); setMessage("안내 사진을 삭제했습니다.");
            })}>삭제</button>
          </div>)}
        </section>}
        {booking.status === "COMPLETED" && <section className="panel stack" id="report-form">
          <h2 ref={reportRef} tabIndex={-1}>동행 요약 리포트 작성</h2><Notice />
          {booking.report?.expired ? <p className="muted">리포트 보관 기간이 끝났습니다.</p> :
            <form className="stack" onSubmit={event => { event.preventDefault(); void sendReport(); }}>
              {([
                ["summaryText", "동행 요약 (필수)", 2000],
                ["nextAppointmentNote", "다음 일정 (선택)", 500],
                ["pharmacyNote", "약국 안내 (선택)", 500],
                ["safetyCheckNote", "귀가 시 확인 사항 (선택)", 500],
              ] as const).map(([key, label, maxLength]) => <div key={key} className="field">
                <label htmlFor={"report-" + key}>{label}</label>
                <textarea id={"report-" + key} value={report[key]} maxLength={maxLength}
                  onChange={event => setReport({ ...report, [key]: event.target.value })} />
              </div>)}
              <button className="button button-primary" type="submit" disabled={busy}>
                <FileText size={19} aria-hidden="true" />{booking.report ? "요약 리포트 다시 게시" : "요약 리포트 게시"}
              </button>
            </form>}
        </section>}
      </div> : <section className="panel stack"><h2>동행 기록</h2><p className="muted">일정을 선택하면 배정을 확인하고 동행 단계를 기록할 수 있습니다.</p></section>}
    </div>
    {warnings.length > 0 && <Dialog title="리포트 문구 확인" onClose={() => !busy && setWarnings([])}>
      <p className="toast" role="alert">의료 판단으로 해석될 수 있는 표현을 찾았습니다.</p>
      <ul>{warnings.map(warning => <li key={warning}>· {warning}</li>)}</ul>
      <label className="check"><input type="checkbox" checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} />
        의료진의 설명을 출처와 함께 사실대로 옮겼음을 확인했습니다.</label>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="actions">
        <button className="button button-outline" type="button" disabled={busy} onClick={() => setWarnings([])}>문구 수정</button>
        <button className="button button-primary" type="button" disabled={!acknowledged || busy} onClick={() => void sendReport(warnings)}>확인하고 게시</button>
      </div>
    </Dialog>}
    {decline && <Dialog title="배정을 거절할까요?" onClose={() => !busy && setDecline(false)}>
      <p>예약은 운영팀의 재배정 대기 목록으로 이동합니다.</p>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="actions"><button className="button button-outline" type="button" disabled={busy} onClick={() => setDecline(false)}>돌아가기</button>
        <button className="button button-danger" type="button" disabled={busy} onClick={() => void act(async () => {
          if (!base) return;
          await api(base + "/response", "POST", checked(responseSchema, { accept: false }));
          setDecline(false); router.push("/manager");
        })}>거절 확정</button>
      </div>
    </Dialog>}
  </div>;
}


