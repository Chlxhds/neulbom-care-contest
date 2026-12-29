import "dotenv/config";
import { db } from "../src/lib/db";
import { DEMO_ACCOUNTS } from "../src/lib/display";
import { STEPS } from "../src/lib/steps";
import { addDays, dateColumn, dateKey } from "../src/lib/time";
import { isDemo, key, seal } from "../src/lib/security";
import { calculatePrice } from "../src/services/pricing";

const packages = [
  ["endoscopy", "수면내시경·건강검진 동행", "검진센터에서 만나 접수부터 검사 후 이동과 귀가 배웅까지 함께합니다.", 180, 85_000, 15_000],
  ["outpatient", "외래·정밀검사 동행", "복잡한 진료 동선을 안내하고 의료진의 설명을 보호자에게 정리해 전합니다.", 120, 65_000, 15_000],
  ["halfday", "반일 프리미엄 동행", "여러 진료와 검사가 잡힌 날, 반나절 동안 일정과 이동을 함께 챙깁니다.", 240, 115_000, 15_000],
  ["global", "영어·중국어 검진 동행", "영어 또는 중국어로 검진 접수, 시설 이용과 이동을 안내합니다.", 180, 120_000, 20_000],
] as const;
const pickups = [
  ["ilwon-exit1", "일원역 1번 출구", "지하철에서 내려 출구 앞에서 만납니다.", 0],
  ["suseo-srt", "수서역 SRT 픽업", "SRT에서 내리신 뒤 수서역 맞이방에서 만납니다.", 15_000],
  ["hospital-lobby", "본관·암병원 로비", "예약된 진료 건물 로비에서 만납니다. 건강의학센터는 운영팀이 장소를 확인합니다.", 0],
  ["home-pickup", "강남·송파 자택 픽업", "강남구·송파구에서 매니저가 집 앞까지 방문합니다.", 30_000],
] as const;

async function seedReport(id: string, endsAt: Date, managerId: string) {
  await db.companionReport.upsert({ where: { reservationId: id }, update: {}, create: {
    reservationId: id, managerId, sentToGuardianAt: endsAt,
    summaryText: seal("접수와 진료실 이동을 도왔습니다. 진료실 안내를 정리해 전하고 일원역 입구에서 배웅했습니다.", id + ":summaryText"),
  } });
}

async function seed() {
  for (const [sortOrder, [slug, name, summary, durationMinutes, basePriceKrw, extra30MinPriceKrw]] of packages.entries()) {
    await db.servicePackage.upsert({ where: { slug }, update: {}, create: {
      slug, name, summary, durationMinutes, basePriceKrw, extra30MinPriceKrw, sortOrder,
    } });
  }
  for (const [slug, name, description, extraFeeKrw] of pickups) {
    await db.pickupOption.upsert({ where: { slug }, update: {}, create: { slug, name, description, extraFeeKrw } });
  }
  if (!isDemo() || process.env.ALLOW_DEMO_SEED !== "true") {
    console.log("기본 코스 4개와 만남 장소 4개를 확인했습니다.");
    return;
  }

  key('MEMO_KEY'); key('AUTH_KEY');
  const [customer, manager] = await Promise.all(DEMO_ACCOUNTS.map(({ account, role, name }) =>
    db.user.upsert({ where: { phone: account }, update: {}, create: { phone: account, role, name } })));
  const profile = await db.managerProfile.upsert({
    where: { userId: manager.id }, update: {},
    create: {
      userId: manager.id, headline: "전 대학병원 건강검진센터 근무 15년", yearsExperience: 15,
      licenseVerified: true, licenseVerifiedAt: new Date(), isActive: true, languages: ["ko", "en"],
      availableAreas: ["강남구", "서초구", "송파구"], bio: "외래와 정밀검사 일정의 접수부터 귀가까지 함께합니다.",
      completedCount: 1,
    },
  });
  const trainee = await db.user.upsert({ where: { phone: "01000002002" }, update: {},
    create: { phone: "01000002002", name: "이정은", role: "MANAGER" } });
  await db.managerProfile.upsert({ where: { userId: trainee.id }, update: {}, create: {
    userId: trainee.id, headline: "전 대학병원 외래 근무 12년", yearsExperience: 12, languages: ["ko", "zh"],
    availableAreas: ["강남구", "송파구"], bio: "검진 접수와 병원 내 이동을 함께합니다.",
  } });

  const course = await db.servicePackage.findUniqueOrThrow({ where: { slug: "outpatient" } });
  const pickup = await db.pickupOption.findUniqueOrThrow({ where: { slug: "ilwon-exit1" } });
  for (const done of [false, true]) {
    const creationKey = done ? "a89709b1-23e8-4e1e-8cd8-7c7c047ec102" : "a89709b1-23e8-4e1e-8cd8-7c7c047ec101";
    const previous = await db.reservation.findUnique({
      where: { customerId_creationKey: { customerId: customer.id, creationKey } }, include: { report: true },
    });
    if (previous) {
      if (done && !previous.report && !previous.sensitivePurgedAt) await seedReport(previous.id, previous.endsAt, profile.id);
      continue;
    }
    const visitDate = dateKey(addDays(new Date(), done ? -2 : 2));
    const meetTime = "10:00";
    const { surchargeReasons: _reasons, ...quote } = calculatePrice({
      ...course, pickupFeeKrw: pickup.extraFeeKrw, visitDate, meetTime,
    });
    const reservation = await db.reservation.create({
      data: {
        ...quote, creationKey, reservationCode: "NB-" + visitDate.replaceAll("-", "") + (done ? "-D02" : "-D01"),
        customerId: customer.id, managerId: done ? profile.id : null,
        servicePackageId: course.id, pickupOptionId: pickup.id, visitDate: dateColumn(visitDate), meetTime,
        patientName: "이늘봄", guardianName: customer.name, guardianPhone: customer.phone,
        nonMedicalConsent: true, actualEndedAt: done ? quote.endsAt : null,
        assignmentAcceptedAt: done ? quote.startsAt : null, sensitiveExpiresAt: addDays(quote.endsAt, 90),
        extra30MinPriceKrw: course.extra30MinPriceKrw, status: done ? "COMPLETED" : "REQUESTED", paymentStatus: "PAID",
        payments: { create: { kind: "CHARGE", purpose: "BOOKING", amountKrw: quote.totalPriceKrw,
          idempotencyKey: "demo:" + creationKey, provider: "mock", providerRef: "mock:" + creationKey } },
        timeline: done ? { create: STEPS.map(({ key, ...step }, index) => ({
          ...step, stepKey: key, actorId: manager.id,
          createdAt: new Date(quote.startsAt.getTime() + index * 24 * 60_000),
        })) } : undefined,
      },
    });
    if (done) await seedReport(reservation.id, quote.endsAt, profile.id);
  }
  console.log("코스 4개, 만남 장소 4개, 역할별 계정과 예약 2건을 확인했습니다.");
}

seed().catch(() => {
  console.error("시드를 적용하지 못했습니다. 데이터베이스 연결과 로컬 키 설정을 확인해 주세요.");
  process.exitCode = 1;
}).finally(() => db.$disconnect());


