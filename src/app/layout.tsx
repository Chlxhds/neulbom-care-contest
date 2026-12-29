import type { Metadata } from "next";
import { Footer, Header } from "@/components/chrome";
import { isPublicTest } from "@/lib/security";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "늘봄 케어 동행", template: "%s | 늘봄 케어 동행" },
  description: "일원역과 삼성서울병원 인근에서 만나는 간호사 출신 병원 동행 매니저. 코스를 비교하고 일정을 예약하세요.",
};

const themeScript = "try { var t = localStorage.getItem('neulbom-theme'); if(t==='dark'||t==='light') document.documentElement.dataset.theme=t; } catch {}";

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ko" suppressHydrationWarning>
    <body>
      <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      <a href="#main" className="skip-link">본문 바로가기</a>
      <Header />
      {isPublicTest() && <p className="shell" role="status">늘봄 공유 테스트 · 예약에는 예시 정보를 사용하고 결제는 토스 테스트 환경에서 진행합니다.</p>}
      {children}
      <Footer />
    </body>
  </html>;
}
