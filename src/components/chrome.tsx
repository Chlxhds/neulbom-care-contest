import Link from "next/link";
import { ArrowUpRight, Sprout } from "lucide-react";
import { sessionActor } from "@/services/auth";
import { ThemeButton, LogoutButton } from "./chrome-actions";

export function Brand() {
  return <Link href="/" className="brand" aria-label="늘봄 케어 동행 홈"><span><Sprout size={23} aria-hidden="true" /></span>늘봄 케어 동행</Link>;
}

export async function Header() {
  const actor = await sessionActor();
  const workspace = actor?.role === "MANAGER" ? { link: "/manager", title: "매니저 일정" } :
    actor?.role === "ADMIN" ? { link: "/admin", title: "운영 대시보드" } : { link: "/reservations", title: "내 예약" };
  return <header className="site-header">
    <div className="shell header-inner">
      <Brand />
      <nav className="site-nav" aria-label="주 메뉴">
        <Link href="/#courses">동행 코스</Link>
        <Link href={workspace.link}>{workspace.title}</Link>
        <Link href="/#guide">이용 안내</Link>
      </nav>
      <div className="header-actions">
        <ThemeButton />
        {actor ? <LogoutButton /> : <Link href="/login" className="header-login">로그인</Link>}
        {(!actor || actor.role === "CUSTOMER") && <Link className="button button-primary header-cta" href="/book">
          예약하기 <ArrowUpRight size={17} aria-hidden="true" />
        </Link>}
      </div>
    </div>
  </header>;
}

export function Footer() {
  return <footer className="site-footer">
    <div className="shell footer-inner">
      <Brand />
      <div><p>일원역·삼성서울병원 인근 간호사 출신 전문 동행</p><p>서울 강남구 일원역을 중심으로 운영합니다.</p></div>
      <Link className="back-link" href="/#guide">이용 안내 <ArrowUpRight size={16} aria-hidden="true" /></Link>
    </div>
  </footer>;
}
