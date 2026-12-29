import { z } from "zod";
import { ko } from "zod/locales";
import { dateColumn } from "./time";

z.config(ko());

const identityNumber = /\d{6}\s*[-‐– ]?\s*[1-8]\d{6}/u;
const clean = (max: number) => z.string().trim().max(max, "입력 가능한 글자 수를 확인해 주세요.")
  .refine(value => !identityNumber.test(value), "주민등록번호를 입력할 수 없습니다.");
const personName = (label: string) => clean(50).refine(value => value.length >= 2 && /\p{L}/u.test(value), label + "을(를) 입력해 주세요.");
export const phone = z.string().trim().regex(/^010[- ]?\d{4}[- ]?\d{4}$/, "휴대전화 번호를 확인해 주세요.")
  .transform(value => value.replace(/[- ]/g, ""));
const isoDate = z.string().regex(/^20\d{2}-\d{2}-\d{2}$/, "날짜를 선택해 주세요.")
  .refine(value => {
    const date = dateColumn(value);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "방문 날짜를 확인해 주세요.");
const meetTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "만남 시간을 선택해 주세요.");
const slug = z.string().regex(/^[a-z0-9-]{1,50}$/, "선택지를 확인해 주세요.");
export const entityId = z.union([z.cuid(), z.uuid()], { error: "대상을 다시 선택해 주세요." });
export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{32}\.[a-f0-9]{64}$/);

export const phoneSchema = z.object({ phone });
export const otpSchema = phoneSchema.extend({ code: z.string().regex(/^\d{6}$/, "인증번호 6자리를 입력해 주세요.") });
export const scheduleSchema = z.object({ visitDate: isoDate, meetTime });
export const quoteSchema = scheduleSchema.extend({ serviceSlug: slug, pickupSlug: slug });
export const bookingSchema = quoteSchema.extend({
  creationKey: z.uuid(),
  patientName: personName("환자 이름"),
  patientAgeGroup: z.enum(["", "19세 이하", "20~39세", "40~59세", "60~79세", "80세 이상"]).optional(),
  guardianName: personName("보호자 이름"),
  guardianPhone: phone,
  languagePreference: z.enum(["ko", "en", "zh"]),
  memo: clean(500).optional(),
  wheelchairNeeded: z.boolean(),
  fastingCheckNeeded: z.boolean(),
  sensitiveMemoConsent: z.boolean(),
  nonMedicalConsent: z.boolean().refine(value => value, "비의료 동행 범위에 동의해 주세요."),
  expectedTotalKrw: z.number().int().nonnegative().optional(),
}).superRefine((value, ctx) => {
  if ((value.memo || value.wheelchairNeeded || value.fastingCheckNeeded) && !value.sensitiveMemoConsent) {
    ctx.addIssue({ code: "custom", path: ["sensitiveMemoConsent"], message: "건강 관련 요청을 입력하려면 별도 동의가 필요합니다." });
  }
});


export const assignSchema = z.object({ managerId: entityId.nullable() });
export const responseSchema = z.object({ accept: z.boolean() });
export const cancelSchema = z.object({ reason: z.enum(["일정 변경", "예약 불필요", "매니저 사정", "운영자 취소", "기타"]), expectedFeeKrw: z.number().int().nonnegative().optional() });
export const changeSchema = scheduleSchema.extend({
  confirmed: z.literal(true),
  expectedDeltaKrw: z.number().int(),
  expectedUpdatedAt: z.iso.datetime(),
});
export const timelineSchema = z.object({
  stepKey: z.enum(["MEETING_DONE", "CHECKIN_ASSIST", "WAITING", "RECOVERY_MEMO", "PAYMENT_PHARMACY", "ESCORT_DONE"]),
  note: clean(400).optional(),
});
export const reportSchema = z.object({
  summaryText: clean(2000).refine(value => value.length >= 5, "요약을 5자 이상 작성해 주세요."),
  nextAppointmentNote: clean(500).optional(),
  pharmacyNote: clean(500).optional(),
  safetyCheckNote: clean(500).optional(),
  confirmedWarnings: z.array(clean(100)).max(8).optional(),
});
export const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  content: clean(700).refine(value => value.length >= 5, "후기를 5자 이상 작성해 주세요."),
});
export const managerSchema = z.object({ licenseVerified: z.boolean(), isActive: z.boolean() }).refine(
  value => !value.isActive || value.licenseVerified,
  { path: ["isActive"], message: "면허를 확인한 매니저만 활성화할 수 있습니다." },
);
export const packageSchema = z.object({
  name: clean(80).refine(value => value.length >= 2, "코스 이름을 입력해 주세요."),
  summary: clean(300).refine(value => value.length >= 5, "코스 설명을 입력해 주세요."),
  durationMinutes: z.number().int().min(30).max(720),
  basePriceKrw: z.number().int().min(1000).max(10_000_000),
  extra30MinPriceKrw: z.number().int().min(0).max(1_000_000),
  isActive: z.boolean(),
}).superRefine(({ name, summary }, ctx) => {
  for (const [path, text] of [["name", name], ["summary", summary]]) {
    if (/(?:삼성\s*서울\s*병원|smc)\s*(?:의\s*)?(?:공식|제휴|승인)|공식\s*(?:동행|제휴)/iu.test(text)) {
      ctx.addIssue({ code: "custom", path: [path], message: "병원의 공식 제휴나 승인을 암시하는 표현을 사용할 수 없습니다." });
    }
  }
});
export const attachmentSchema = z.object({
  contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  base64: z.base64().max(933_336, "700KB 이하 안내 사진을 선택해 주세요."),
  nonSensitiveConfirmed: z.literal(true),
});
export const emptySchema = z.strictObject({});




