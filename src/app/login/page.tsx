import type { Metadata } from "next";
import { isDemo, isPublicTest } from "@/lib/security";
import { PageTitle } from "@/components/ui";
import { LoginForm, PublicTestLogin } from "@/components/login-form";

export const metadata: Metadata = { title: "휴대전화 로그인" };
export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (isPublicTest()) return <main id="main" className="auth-page page">
    <PageTitle heading="늘봄 예약 테스트" description="초대 링크로 입장해 예시 정보로 동행 예약과 테스트 결제를 진행할 수 있습니다." />
    <PublicTestLogin next={typeof next === "string" ? next : undefined} />
  </main>;
  return <main id="main" className="auth-page page">
    <PageTitle heading="휴대전화 로그인" description="예약과 동행 기록을 보려면 휴대전화 번호를 인증해 주세요." />
    <LoginForm next={typeof next === "string" ? next : undefined} demo={isDemo()} defaultOtp={isDemo() && process.env.MOCK_OTP === "123456"} />
  </main>;
}
