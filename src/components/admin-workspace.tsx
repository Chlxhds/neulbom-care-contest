"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { api, checked, errorText } from "@/lib/client-api";
import { LANGUAGES, won } from "@/lib/display";
import { clockLabel, dateLabel } from "@/lib/time";
import { assignSchema, managerSchema, packageSchema } from "@/lib/validation";
import type { AdminOverview } from "@/services/management";
import type { ReservationCard } from "@/services/reservation-read";
import { Status } from "./ui";

const actions: Record<string, string> = {
  ASSIGN: "매니저 배정", UNASSIGN: "배정 해제", ACCEPT: "배정 수락", DECLINE: "배정 거절",
  CANCEL: "예약 취소", RESCHEDULE: "예약 일정 변경", TIMELINE: "동행 단계 기록", REPORT: "리포트 게시",
  MANAGER_STATUS: "매니저 상태 변경", PACKAGE_UPDATE: "코스 요금 변경",
  ATTACHMENT_ADD: "안내 사진 등록", ATTACHMENT_REMOVE: "안내 사진 삭제",
};
type Action = (work: () => Promise<void>, message: string) => Promise<void>;

export function AdminWorkspace({ overview, rows }: { overview: AdminOverview; rows: ReservationCard[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const { metrics, managers, packages, auditLogs } = overview;
  const queue = rows.filter(row => row.status === "REQUESTED").reverse();

  async function act(work: () => Promise<void>, success: string) {
    setBusy(true); setError(""); setMessage("");
    try { await work(); setMessage(success); router.refresh(); }
    catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  return <div className="stack">
    <div className="metric-grid">
      {[
        ["오늘 예약", metrics.today + "건"], ["배정 대기", metrics.waiting + "건"], ["동행 중", metrics.active + "건"],
        ["이번 달 순매출", won(metrics.monthlyNetKrw)], ["면허 확인 대기", metrics.pending + "명"],
      ].map(([label, value]) => <div key={label} className="metric"><span>{label}</span><strong>{value}</strong></div>)}
    </div>
    <nav className="actions" aria-label="운영 대시보드 메뉴">
      <a className="button button-outline" href="#assignment">배정 대기</a>
      <a className="button button-outline" href="#bookings">전체 예약</a>
      <a className="button button-outline" href="#managers">매니저 관리</a>
      <a className="button button-outline" href="#packages">코스·요금</a>
      <a className="button button-outline" href="#audit">감사 로그</a>
    </nav>
    {message && <p className="success" role="status">{message}</p>}
    {error && <p className="toast" role="alert">{error}</p>}
    <section className="panel stack" id="assignment" aria-labelledby="assignment-title">
      <h2 id="assignment-title">배정 대기</h2>
      {queue.length ? <ul className="ops-list">{queue.map(row => <li key={row.id}>
        <div className="row-between">
          <div><strong>{row.serviceName}</strong><p className="muted">{row.reservationCode} · {dateLabel(row.date)} {row.meetTime} · {LANGUAGES[row.languagePreference]}</p></div>
          <AssignForm row={row} managers={managers} act={act} busy={busy} />
        </div>
      </li>)}</ul> : <p className="muted">배정 대기 중인 예약이 없습니다.</p>}
    </section>
    <section className="panel stack" id="bookings">
      <h2>전체 예약</h2>
      {rows.length ? <ul className="ops-list">{rows.map(row => <li key={row.id}>
        <div className="row-between">
          <div><strong>{row.serviceName}</strong><p className="muted">{row.reservationCode} · {dateLabel(row.date)} {row.meetTime}{row.managerName && " · " + row.managerName}</p></div>
          <div className="actions"><Status value={row.status} />
            <Link className="button button-outline button-small" href={"/reservations/" + row.id}>상세 보기 <ArrowRight size={17} aria-hidden="true" /></Link>
          </div>
        </div>
        {row.status === "ASSIGNED" && <div className="actions">
          <AssignForm row={row} managers={managers} act={act} busy={busy} />
          <button className="button button-plain" type="button" disabled={busy} onClick={() => void act(async () => {
            await api("/api/reservations/" + row.id + "/assign", "POST", checked(assignSchema, { managerId: null }));
          }, "배정을 해제했습니다.")}>배정 해제</button>
        </div>}
      </li>)}</ul> : <p className="muted">등록된 예약이 없습니다.</p>}
    </section>
    <section className="panel stack" id="managers">
      <h2>매니저 면허·활동 관리</h2>
      {managers.length ? <ul className="ops-list">{managers.map(manager => <li key={manager.id}>
        <div className="row-between"><div><strong>{manager.user.name}</strong><p className="muted">{manager.headline} · {manager.languages.map(lang => LANGUAGES[lang]).join(", ")}</p></div>
          <ManagerForm key={String(manager.licenseVerified) + manager.isActive} manager={manager} act={act} busy={busy} />
        </div>
      </li>)}</ul> : <p className="muted">등록된 매니저가 없습니다.</p>}
    </section>
    <section className="panel stack" id="packages">
      <h2>코스·요금 관리</h2>
      <ul className="ops-list">{packages.map(course => <li key={course.id}>
        <details>
          <summary className="back-link">{course.name} · {won(course.basePriceKrw)}{course.isActive ? "" : " · 판매 중지"}</summary>
          <CourseForm key={JSON.stringify(course)} course={course} act={act} busy={busy} />
        </details>
      </li>)}</ul>
    </section>
    <section className="panel stack" id="audit">
      <h2>최근 감사 로그</h2>
      {auditLogs.length ? <ul className="ops-list">{auditLogs.map(log => <li className="row-between" key={log.id}>
        <div><strong>{actions[log.action] ?? log.action}</strong><p className="muted">{log.actor.name} · {log.targetId}</p></div>
        <time className="muted" dateTime={log.createdAt}>{dateLabel(new Date(log.createdAt))} {clockLabel(log.createdAt)}</time>
      </li>)}</ul> : <p className="muted">기록된 운영 작업이 없습니다.</p>}
    </section>
  </div>;
}

function AssignForm({ row, managers, act, busy }: { row: ReservationCard; managers: AdminOverview["managers"]; act: Action; busy: boolean }) {
  const eligible = managers.filter(manager => manager.isActive && manager.licenseVerified && manager.languages.includes(row.languagePreference));
  const [value, setValue] = useState("");
  const label = row.status === "ASSIGNED" ? "재배정" : "배정";
  if (!eligible.length) return <p className="muted">요청 언어로 배정할 수 있는 매니저가 없습니다.</p>;
  return <form className="actions" onSubmit={event => {
    event.preventDefault();
    void act(async () => {
      await api("/api/reservations/" + row.id + "/assign", "POST", checked(assignSchema, { managerId: value }));
    }, "매니저를 배정했습니다.");
  }}>
    <label className="field"><span className="sr-only">배정 매니저 {row.reservationCode}</span>
      <select required value={value} onChange={event => setValue(event.target.value)}>
        <option value="">매니저 선택</option>{eligible.map(manager => <option key={manager.id} value={manager.id}>{manager.user.name}</option>)}
      </select>
    </label>
    <button className="button button-primary" type="submit" disabled={busy || !value}>{label}</button>
  </form>;
}

function ManagerForm({ manager, act, busy }: { manager: AdminOverview["managers"][number]; act: Action; busy: boolean }) {
  const [verified, setVerified] = useState(manager.licenseVerified);
  const [active, setActive] = useState(manager.isActive);
  return <form className="actions" onSubmit={event => { event.preventDefault(); void act(async () => {
    await api("/api/admin/managers/" + manager.id, "PATCH", checked(managerSchema, { licenseVerified: verified, isActive: active }));
  }, "매니저 정보를 저장했습니다."); }}>
    <label className="check"><input type="checkbox" checked={verified} onChange={event => {
      setVerified(event.target.checked); if (!event.target.checked) setActive(false);
    }} />면허 확인</label>
    <label className="check"><input type="checkbox" checked={active} disabled={!verified} onChange={event => setActive(event.target.checked)} />활동 중</label>
    <button className="button button-outline button-small" type="submit" disabled={busy}>저장</button>
  </form>;
}

function CourseForm({ course, act, busy }: { course: AdminOverview["packages"][number]; act: Action; busy: boolean }) {
  const [values, setValues] = useState({
    name: course.name, summary: course.summary, durationMinutes: course.durationMinutes,
    basePriceKrw: course.basePriceKrw, extra30MinPriceKrw: course.extra30MinPriceKrw, isActive: course.isActive,
  });
  return <form className="form-grid" onSubmit={event => { event.preventDefault(); void act(async () => {
    await api("/api/admin/packages/" + course.id, "PATCH", checked(packageSchema, values));
  }, "코스 정보를 저장했습니다."); }}>
    <label className="field"><span>코스 이름</span><input value={values.name} maxLength={80} onChange={event => setValues({ ...values, name: event.target.value })} /></label>
    <label className="field"><span>코스 설명</span><input value={values.summary} maxLength={300} onChange={event => setValues({ ...values, summary: event.target.value })} /></label>
    {([["durationMinutes", "동행 시간 (분)"], ["basePriceKrw", "기본요금 (원)"], ["extra30MinPriceKrw", "연장 30분 요금 (원)"]] as const)
      .map(([key, label]) => <label key={key} className="field"><span>{label}</span>
        <input type="number" required min={0} value={values[key]} onChange={event => setValues({ ...values, [key]: Number(event.target.value) })} />
      </label>)}
    <label className="check"><input type="checkbox" checked={values.isActive} onChange={event => setValues({ ...values, isActive: event.target.checked })} />판매 중</label>
    <button className="button button-primary" type="submit" disabled={busy}>코스 정보 저장</button>
  </form>;
}
