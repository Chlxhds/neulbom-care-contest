"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, CalendarDays, Equal, MessagesSquare } from "lucide-react";
import type { GenRankData, GenRankQuestion, RankedApp } from "@/lib/genrank-data";
import styles from "./contest.module.css";

const number = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 });
const formatWeek = (week: string) => week.split("-").map((part, i) => i === 0 ? part + "년" : Number(part) + (i === 1 ? "월" : "일")).join(" ");

function countFor(question: GenRankQuestion, appId: string) {
  return question.models.reduce((count, model) => count + (model.mentions[appId] ?? 0), 0);
}

function MentionBar({ mentions, total, second = false }: { mentions: number; total: number; second?: boolean }) {
  if (!total) return <span className={styles.cellText}>측정 없음</span>;
  return <div className={second ? `${styles.barCell} ${styles.second}` : styles.barCell}>
    <span className={styles.cellText}>{mentions} <span className={styles.denominator}>/ {total}</span></span>
    <div className={styles.bar} aria-hidden="true"><span style={{ width: `${(mentions / total) * 100}%` }} /></div>
  </div>;
}

function AppSelect({ label, value, otherId, apps, onChange }: {
  label: string; value: string; otherId: string; apps: RankedApp[]; onChange: (id: string) => void;
}) {
  return <label className={styles.selectLabel}>
    <span>{label}</span>
    <select value={value} onChange={event => onChange(event.target.value)}>
      {apps.map(app => <option key={app.id} value={app.id} disabled={app.id === otherId}>{app.name}</option>)}
    </select>
  </label>;
}

function ScenarioComparison({ questions, apps }: { questions: GenRankQuestion[]; apps: RankedApp[] }) {
  const initial = questions.find(question => question.label === "진료 예약·접수") ?? questions[0];
  const byMentions = [...apps].sort((a, b) => countFor(initial, b.id) - countFor(initial, a.id));
  const [selected, setSelected] = useState(initial.slug);
  const [leftId, setLeftId] = useState(byMentions[0].id);
  const [rightId, setRightId] = useState(byMentions[1].id);
  const question = questions.find(item => item.slug === selected) ?? initial;
  const left = apps.find(app => app.id === leftId) ?? byMentions[0];
  const right = apps.find(app => app.id === rightId) ?? byMentions[1];
  const total = question.models.reduce((count, model) => count + model.replies, 0);
  const leftMentions = countFor(question, left.id);
  const rightMentions = countFor(question, right.id);
  const lead = leftMentions > rightMentions ? left.name : right.name;
  const gap = Math.abs(leftMentions - rightMentions);

  return <section id="compare" className={styles.compare} aria-labelledby="compare-title">
    <div className={styles.sectionHeading}>
      <div><h2 id="compare-title">상황별 앱 비교</h2><p>질문과 앱 두 개를 골라 AI 서비스별 언급 횟수를 확인하세요.</p></div>
    </div>
    <fieldset className={styles.scenarios}>
      <legend className="sr-only">비교할 질문</legend>
      {questions.map(item => <label key={item.slug} className={styles.scenario}>
        <input type="radio" name="genrank-question" value={item.slug} checked={question.slug === item.slug} onChange={() => setSelected(item.slug)} />
        <span>{item.label}</span>
      </label>)}
    </fieldset>
    <div className={styles.question}>
      <MessagesSquare size={23} aria-hidden="true" />
      <div><h3>{question.title}</h3><p><time dateTime={question.week}>{formatWeek(question.week)}</time> 주차 · 유효 응답 {total}개</p></div>
    </div>
    <div className={styles.selectors}>
      <AppSelect label="비교 앱 1" value={left.id} otherId={right.id} apps={apps} onChange={setLeftId} />
      <AppSelect label="비교 앱 2" value={right.id} otherId={left.id} apps={apps} onChange={setRightId} />
    </div>
    <p className={styles.insight} role="status">{gap > 0
      ? <>이 질문에서 <strong>{lead}</strong> 언급이 {gap}건 더 많았어요.</>
      : <>두 앱 모두 {leftMentions}개 응답에 언급됐어요.</>}
    </p>
    <table className={styles.table}>
      <caption className="sr-only">AI 서비스별 앱 언급 응답 수와 유효 응답 수</caption>
      <thead><tr><th scope="col">응답 출처</th><th scope="col"><span className={styles.dot} />{left.name}</th><th scope="col"><span className={`${styles.dot} ${styles.dotSecond}`} />{right.name}</th></tr></thead>
      <tbody>
        <tr className={styles.totalRow}><th scope="row">전체 응답</th><td><MentionBar mentions={leftMentions} total={total} /></td><td><MentionBar mentions={rightMentions} total={total} second /></td></tr>
        {question.models.map(model => <tr key={model.id}>
          <th scope="row">{model.name}</th>
          <td><MentionBar mentions={model.mentions[left.id] ?? 0} total={model.replies} /></td>
          <td><MentionBar mentions={model.mentions[right.id] ?? 0} total={model.replies} second /></td>
        </tr>)}
      </tbody>
    </table>
    <p className={styles.note}>숫자는 <strong>언급된 응답 / 유효 응답</strong>이에요. 한 응답에 여러 앱이 나올 수 있으며, 실제 예약 가능 여부는 각 앱에서 확인할 수 있어요.</p>
  </section>;
}

function RankChange({ app }: { app: RankedApp }) {
  if (app.previousRank === null) return <span aria-label="이전 순위 없음">—</span>;
  const change = app.previousRank - app.rank;
  if (!change) return <span className={styles.change}><Equal size={15} aria-hidden="true" /> 동일</span>;
  return <span className={`${styles.change} ${change > 0 ? styles.up : styles.down}`}>
    {change > 0 ? <ArrowUp size={14} aria-hidden="true" /> : <ArrowDown size={14} aria-hidden="true" />}
    {Math.abs(change)}<span className="sr-only">계단 {change > 0 ? "상승" : "하락"}</span>
  </span>;
}

export function BookingAppComparison({ data }: { data: GenRankData }) {
  return <div className={styles.results}>
    {data.questions.length > 0 && data.rankings.length > 1
      ? <ScenarioComparison questions={data.questions} apps={data.rankings} />
      : <p className={styles.status}>상황별 응답 데이터가 아직 준비되지 않았어요. 이번 주 종합 순위를 확인해 주세요.</p>}
    <section className={styles.ranking} aria-labelledby="ranking-title">
      <div className={styles.sectionHeading}>
        <div><h2 id="ranking-title">이번 주 종합 순위</h2><p>비대면 진료 및 병원 예약 앱 · {number.format(data.total)}개 중 상위 {data.rankings.length}개</p></div>
        <span className={styles.edition}><CalendarDays size={16} aria-hidden="true" /><time dateTime={data.week}>{formatWeek(data.week)}</time></span>
      </div>
      <table className={`${styles.table} ${styles.rankTable}`}>
        <caption className="sr-only">GenRank.com 카테고리 종합 순위</caption>
        <thead><tr><th scope="col">순위</th><th scope="col">브랜드</th><th scope="col">GenRank 점수</th><th scope="col">이전 대비</th></tr></thead>
        <tbody>{data.rankings.map(app => <tr key={app.id}>
          <td><span className={app.rank === 1 ? styles.rankFirst : styles.rankNumber}>{app.rank}</span></td>
          <th scope="row">{app.name}</th><td className={styles.score}>{number.format(app.score)}</td><td><RankChange app={app} /></td>
        </tr>)}</tbody>
      </table>
      <p className={styles.note}>GenRank 점수는 이 카테고리 안에서 AI가 브랜드를 얼마나 자주, 얼마나 앞에서 언급했는지 나타내요.</p>
      {data.previousWeek && <p className={styles.note}>순위 변동 기준 <time dateTime={data.previousWeek}>{formatWeek(data.previousWeek)}</time> 에디션</p>}
    </section>
  </div>;
}
