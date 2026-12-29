"use client";

import Link from "next/link";
import { PageTitle } from "@/components/ui";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main id="main" className="shell page">
    <PageTitle heading="화면을 불러오지 못했습니다" description="연결 상태를 확인한 후 다시 시도해 주세요." />
    <div className="actions">
      <button type="button" className="button button-primary" onClick={reset}>다시 시도</button>
      <Link className="button button-outline" href="/">홈으로 돌아가기</Link>
    </div>
  </main>;
}
