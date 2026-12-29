import Link from "next/link";
import { ArrowRight, CalendarDays, Check, ChevronLeft, Clock3, Info, MapPin } from "lucide-react";
import { NON_MEDICAL_NOTICE, STATUS_LABEL, won } from "@/lib/display";
import { clockLabel, dateLabel } from "@/lib/time";
import { STEPS } from "@/lib/steps";
import type { ReservationCard, ReservationDetail } from "@/services/reservation-read";

export function Notice({ children = NON_MEDICAL_NOTICE }: { children?: React.ReactNode }) {
  return <aside className="notice"><Info aria-hidden="true" size={19} /><p>{children}</p></aside>;
}

export function Status({ value }: { value: string }) {
  return <span className={"status " + (["IN_PROGRESS", "COMPLETED", "ASSIGNED"].includes(value) ? "status-green" : "")}>
    {STATUS_LABEL[value] ?? value}
  </span>;
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link className="back-link" href={href}><ChevronLeft size={19} aria-hidden="true" />{children}</Link>;
}

export function PageTitle({ heading, description, action }: { heading: string; description?: string; action?: React.ReactNode }) {
  return <div className="page-title">
    <div><h1>{heading}</h1>{description && <p>{description}</p>}</div>{action}
  </div>;
}

export function Timeline({ events }: { events: ReservationDetail["timeline"] }) {
  return <ol className="timeline" aria-label="동행 진행 단계">
    {STEPS.map((step, index) => {
      const event = events.find(item => item.stepKey === step.key);
      const next = index === events.length;
      return <li key={step.key} className={event ? "timeline-done" : ""}>
        <span className="timeline-dot">{event ? <Check size={17} aria-hidden="true" /> : index + 1}</span>
        <div>
          <div className="timeline-title">
            <strong>{step.title}</strong>
            {event ? <time dateTime={event.createdAt}>{clockLabel(event.createdAt)}</time> : next && <span>예정</span>}
          </div>
          {event && <p>{event.message}</p>}{event?.note && <p className="note-text">{event.note}</p>}
        </div>
      </li>;
    })}
  </ol>;
}

export function BookingCard({ booking }: { booking: ReservationCard }) {
  return <article className="panel booking-card">
    <div className="row-between"><span className="mono">{booking.reservationCode}</span><Status value={booking.status} /></div>
    <h2>{booking.serviceName}</h2>
    <div className="stack small-links">
      <span><CalendarDays size={18} aria-hidden="true" />{dateLabel(booking.date)} {booking.meetTime}</span>
      <span><MapPin size={18} aria-hidden="true" />{booking.pickupName}</span>
      {booking.managerName && <span><Check size={18} aria-hidden="true" />{booking.managerName} 매니저</span>}
    </div>
    <div className="row-between border-top">
      <strong className="mono">{won(booking.totalPriceKrw)}</strong>
      <Link className="button button-outline button-small" href={"/reservations/" + booking.id}>
        상세 보기 <ArrowRight size={17} aria-hidden="true" />
      </Link>
    </div>
  </article>;
}

export function ScheduleLine({ booking }: { booking: ReservationCard }) {
  return <div className="stack small-links">
    <span><CalendarDays size={18} aria-hidden="true" />{dateLabel(booking.date)}</span>
    <span><Clock3 size={18} aria-hidden="true" />{booking.meetTime} ~ {booking.expectedEndTime}{booking.expectedEndTime < booking.meetTime && " (다음 날)"}</span>
    <span><MapPin size={18} aria-hidden="true" />{booking.pickupName}</span>
  </div>;
}
