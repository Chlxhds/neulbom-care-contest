import type { Metadata } from "next";
import { AppError } from "@/lib/errors";
import { PageTitle } from "@/components/ui";
import { sharedTimeline } from "@/services/sharing";
import { ShareTimeline } from "@/components/share-timeline";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "가족 동행 타임라인", robots: { index: false, follow: false } };
export default async function Share({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  try {
    const data = await sharedTimeline(token);
    return <main id="main" className="narrow page">
      <PageTitle heading="가족 동행 타임라인" description="새로운 진행 단계가 등록되면 화면이 자동으로 갱신됩니다." />
      <ShareTimeline token={token} initial={data} />
    </main>;
  } catch (error) {
    if (!(error instanceof AppError) || error.status !== 404) throw error;
    return <main id="main" className="narrow page"><PageTitle heading="공유 링크를 열 수 없습니다" description="링크가 만료되었거나 공유가 종료되었습니다." /></main>;
  }
}
