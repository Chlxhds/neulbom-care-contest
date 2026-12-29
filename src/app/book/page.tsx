import type { Metadata } from "next";
import { BookingWizard } from "@/components/booking-wizard";
import { Notice, PageTitle } from "@/components/ui";
import { dateKey } from "@/lib/time";
import { NON_MEDICAL_NOTICE, TRAVEL_NOTICE } from "@/lib/display";
import { pageActor } from "@/services/auth";
import { catalog } from "@/services/catalog";
import { isDemo, isPublicTest } from "@/lib/security";

export const metadata: Metadata = { title: "동행 예약하기" };
export default async function Book({ searchParams }: { searchParams: Promise<{ course?: string }> }) {
  const { course } = await searchParams;
  const selected = typeof course === "string" && /^[a-z0-9-]{1,50}$/.test(course) ? course : "";
  const actor = await pageActor("/book" + (selected ? "?course=" + selected : ""), "CUSTOMER");
  const { packages, pickups } = await catalog();
  return <main id="main" className="narrow page">
    <PageTitle heading="동행 예약하기" description="코스와 장소부터 차례대로 선택해 주세요." />
    <div className="stack">
      <Notice>{NON_MEDICAL_NOTICE} {TRAVEL_NOTICE}</Notice>
      <BookingWizard packages={packages} pickups={pickups} initialCourse={selected} today={dateKey()} demo={isDemo() && process.env.PAYMENT_PROVIDER === "mock"}
        guardianName={actor.name === "고객" ? "" : actor.name} publicTest={isPublicTest()} />
    </div>
  </main>;
}

