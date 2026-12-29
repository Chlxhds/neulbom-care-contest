import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowUpRight, CalendarDays, ChartNoAxesColumnIncreasing, ClipboardList } from "lucide-react";
import { connection } from "next/server";
import { genRankCategory, getGenRankData } from "@/lib/genrank-data";
import { BookingAppComparison } from "./comparison";
import styles from "./contest.module.css";

export const metadata: Metadata = {
  title: "병원 예약 앱 비교",
  description: "진료 예약, 소아과 접수, 야간·주말 등 상황별로 병원 예약 앱이 AI 응답에 얼마나 언급됐는지 비교합니다. 출처 GenRank.com",
};

export default async function ContestPage() {
  await connection();
  const { data, stale } = await getGenRankData();
  const canCompare = !!data && data.rankings.length > 1 && data.questions.length > 0;

  return <main className={styles.page} id="main">
    <section className={styles.hero} aria-labelledby="contest-title">
      <div className={styles.heroContent}>
        <p className={styles.kicker}><ClipboardList size={17} aria-hidden="true" /> 늘봄 병원 방문 준비</p>
        <h1 id="contest-title">병원 예약 앱 비교</h1>
        <p className={styles.intro}>진료 예약, 아이 소아과 접수, 야간·주말처럼 상황을 바꿔 보세요. AI 응답에서 어떤 앱이 얼마나 자주 언급됐는지 비교할 수 있어요.</p>
        <div className={styles.heroActions}>
          {canCompare && <a className={styles.primary} href="#compare">상황별로 비교 <ArrowDown size={17} aria-hidden="true" /></a>}
          <a className={styles.source} href={genRankCategory} target="_blank" rel="noreferrer">출처 GenRank.com <ArrowUpRight size={15} aria-hidden="true" /></a>
        </div>
      </div>
      <div className={styles.heroImage}>
        <Image src="/companion.png" alt="병원 로비에서 함께 걸어가는 어르신과 동행 매니저" fill sizes="(max-width: 580px) 100vw, 440px" />
      </div>
    </section>

    {data?.rankings.length ? <>
      {stale && <p className={styles.status}>GenRank 연결이 지연되어 마지막으로 받은 측정 결과를 보여드리고 있어요.</p>}
      <BookingAppComparison data={data} />
    </> : <section className={styles.empty} aria-labelledby="unavailable-title">
      <ChartNoAxesColumnIncreasing size={28} aria-hidden="true" />
      <h2 id="unavailable-title">비교 데이터를 불러올 수 없어요</h2>
      <p>잠시 뒤 다시 열거나 GenRank.com에서 원본 결과를 확인해 주세요.</p>
      <a className={styles.secondary} href={genRankCategory} target="_blank" rel="noreferrer">GenRank 원본 보기 <ArrowUpRight size={16} aria-hidden="true" /></a>
    </section>}

    <section className={styles.next} aria-labelledby="next-title">
      <span className={styles.nextIcon}><CalendarDays size={24} aria-hidden="true" /></span>
      <div><h2 id="next-title">진료 일정이 잡혔나요?</h2><p>병원에 함께 가는 사람이 필요하다면, 늘봄 동행 코스와 만남 장소를 확인해 보세요.</p></div>
      <Link className={styles.secondary} href="/#courses">동행 코스 보기 <ArrowUpRight size={16} aria-hidden="true" /></Link>
    </section>
  </main>;
}
