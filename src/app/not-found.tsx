import Link from "next/link";
import { PageTitle } from "@/components/ui";

export default function NotFound() {
  return <main id="main" className="shell page">
    <PageTitle heading="페이지를 찾을 수 없습니다" description="주소를 확인하거나 홈에서 다시 찾아 주세요." />
    <Link className="button button-primary" href="/">홈으로 돌아가기</Link>
  </main>;
}
