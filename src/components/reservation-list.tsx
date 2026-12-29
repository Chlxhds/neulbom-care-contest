"use client";

import { useState } from "react";
import { BookingCard } from "./ui";
import type { ReservationCard } from "@/services/reservation-read";

const groups = [
  { label: "진행 중", statuses: ["IN_PROGRESS"], empty: "진행 중인 동행이 없습니다." },
  { label: "예정", statuses: ["PENDING_PAYMENT", "REQUESTED", "ASSIGNED"], empty: "예정된 동행 예약이 없습니다." },
  { label: "완료", statuses: ["COMPLETED", "CANCELLED", "REFUNDED"], empty: "완료되거나 취소된 동행이 없습니다." },
];
export function ReservationList({ rows }: { rows: ReservationCard[] }) {
  const [tab, setTab] = useState(rows.some(row => row.status === "IN_PROGRESS") ? 0 : 1);
  const selected = groups[tab];
  const list = rows.filter(row => selected.statuses.includes(row.status));
  if (tab === 1) list.reverse();
  return <section>
    <div className="tabs" aria-label="예약 상태">{groups.map(({ label, statuses }, index) =>
      <button className="button button-outline" type="button" key={label} aria-pressed={index === tab} onClick={() => setTab(index)}>
        {label} {rows.filter(row => statuses.includes(row.status)).length}
      </button>)}</div>
    {list.length ? <div className="list-grid">{list.map(booking => <BookingCard key={booking.id} booking={booking} />)}</div> :
      <div className="panel muted">{selected.empty}</div>}
  </section>;
}
