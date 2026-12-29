import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, BadgeCheck, CalendarDays, ClipboardList, Clock3, HeartHandshake, Languages, MapPin, Route, Stethoscope } from "lucide-react";
import { catalog } from "@/services/catalog";
import { durationLabel, TRAVEL_NOTICE, won } from "@/lib/display";
import { Notice } from "@/components/ui";

export const dynamic = "force-dynamic";
const courseIcons = { endoscopy: ClipboardList, outpatient: Stethoscope, halfday: Clock3, global: Languages };
const benefits = [
  { icon: BadgeCheck, title: "33년 간호 경력", body: "대학병원 근무 경험을 갖춘 운영진" },
  { icon: Route, title: "수서역 SRT 픽업", body: "일원역·병원 로비·자택에서도 만남" },
  { icon: HeartHandshake, title: "실시간 진행 알림", body: "가족과 진행 상황 공유 및 동행 리포트" },
];

export default async function Home() {
  const { packages } = await catalog();
  return <main id="main">
    <section className="hero shell" aria-labelledby="hero-title">
      <div className="hero-content">
        <p className="locator"><MapPin size={18} aria-hidden="true" /> 일원역 · 삼성서울병원 인근</p>
        <h1 id="hero-title">병원 가는 날,<br />늘봄이 함께합니다</h1>
        <p className="hero-description">간호사 출신 동행 매니저가 접수부터 귀가까지 함께하고, 진행 상황을 보호자에게 전합니다.</p>
        <div className="hero-actions">
          <Link className="button button-primary" href="/book"><CalendarDays size={20} aria-hidden="true" />동행 예약하기 <ArrowRight size={19} aria-hidden="true" /></Link>
          <Link className="button button-outline" href="#courses">코스 비교하기</Link>
        </div>
      </div>
      <div className="hero-image">
        <Image src="/companion.png" alt="밝은 로비에서 어르신과 동행 매니저가 함께 걷는 모습" fill preload sizes="(max-width: 760px) 100vw, 52vw" />
      </div>
    </section>
    <section className="shell trust-list" aria-label="늘봄 동행 서비스 특징">
      {benefits.map(({ icon: Icon, title, body }) => <div className="trust-item" key={title}>
        <span className="feature-icon"><Icon size={23} aria-hidden="true" /></span>
        <div><strong>{title}</strong><p>{body}</p></div>
      </div>)}
    </section>
    <section className="shell course-section" id="courses">
      <div className="section-title">
        <h2>내 일정에 맞는 동행 코스</h2><p>진료와 검사 일정에 맞춰 함께할 시간을 골라 보세요.</p>
      </div>
      {packages.length === 0 && <p className="panel">현재 예약 가능한 코스를 준비하고 있습니다.</p>}
      <div className="course-grid">
        {packages.map(course => {
          const Icon = courseIcons[course.slug as keyof typeof courseIcons] ?? HeartHandshake;
          return <article key={course.id} className="course-card">
            <span className="feature-icon"><Icon size={24} aria-hidden="true" /></span>
            <h3>{course.name}</h3><p>{course.summary}</p>
            <div className="course-price"><strong className="mono">{won(course.basePriceKrw)}</strong><span>{durationLabel(course.durationMinutes)}</span></div>
            <p className="muted">연장 30분당 {won(course.extra30MinPriceKrw)}</p>
            <Link className="button button-outline" href={"/book?course=" + course.slug}>
              이 코스 예약 <ArrowUpRight size={17} aria-hidden="true" />
              <span className="sr-only"> {course.name}</span>
            </Link>
          </article>;
        })}
      </div>
      <p className="course-note muted">{TRAVEL_NOTICE}</p>
    </section>
    <section className="shell guide-section" id="guide">
      <div className="section-title"><h2>동행 이용 안내</h2></div>
      <div className="guide-grid">
        <article className="panel"><h3>만남 장소</h3><p>일원역 1번 출구, 수서역 맞이방, 병원 로비에서 만날 수 있어요. 강남·송파 자택 픽업도 선택할 수 있습니다.</p></article>
        <article className="panel"><h3>보호자 알림</h3><p>만남부터 배웅까지 6단계 진행 상황을 확인하고, 가족에게 타임라인 링크를 공유할 수 있습니다.</p></article>
        <article className="panel"><h3>요금과 취소</h3><p>주말·공휴일, 오전 7시 30분 전이나 오후 7시 이후에 서비스 기본요금의 30%를 가산합니다. 방문 24시간 전까지 무료로 취소할 수 있습니다.</p></article>
      </div>
      <Notice />
    </section>
  </main>;
}

