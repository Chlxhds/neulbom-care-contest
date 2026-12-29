"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import type { PickupOption, ServicePackage } from "@prisma/client";
import { api, ApiError, checked, errorText } from "@/lib/client-api";
import { LANGUAGES, TRAVEL_NOTICE, durationLabel, won } from "@/lib/display";
import { openCheckout, type CheckoutResponse } from "@/lib/toss-checkout-client";
import { bookingSchema, quoteSchema } from "@/lib/validation";
import { testBookingData } from "@/lib/test-booking-data";
import { Notice } from "./ui";

type Input = z.input<typeof bookingSchema>;
type Output = z.output<typeof bookingSchema>;
type Quote = { totalPriceKrw: number; basePriceKrw: number; pickupFeeKrw: number; surchargeKrw: number;
  discountKrw: number; surchargeReasons: string[]; extra30MinPriceKrw: number; expectedEndTime: string };
const steps = ["코스", "장소", "일정·정보", "확인·결제"];

export function BookingWizard({ packages, pickups, initialCourse, today, guardianName, demo, publicTest }: {
  packages: ServicePackage[]; pickups: PickupOption[]; initialCourse: string; today: string; guardianName: string; demo: boolean; publicTest: boolean;
}) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [createdId, setCreatedId] = useState("");
  const creationKey = useRef("");
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useForm<Input, unknown, Output>({
    resolver: zodResolver(bookingSchema), shouldUnregister: false,
    defaultValues: {
      serviceSlug: packages.some(course => course.slug === initialCourse) ? initialCourse : "",
      pickupSlug: "", visitDate: "", meetTime: "", patientName: "", patientAgeGroup: "",
      guardianName, guardianPhone: "", languagePreference: "ko", memo: "", creationKey: "110c4400-4400-4400-8400-441040404404",
      wheelchairNeeded: false, fastingCheckNeeded: false, sensitiveMemoConsent: false, nonMedicalConsent: false,
      ...(publicTest ? testBookingData : {}),
    },
  });
  const { register, getValues, formState: { errors }, setError: setFieldError, clearErrors } = form;
  function go(index: number) {
    setStep(index);
    requestAnimationFrame(() => heading.current?.focus());
  }

  async function advance() {
    setError("");
    clearErrors();
    const current = getValues();
    if (step === 0 && !packages.some(course => course.slug === current.serviceSlug)) { setError("동행 코스를 선택해 주세요."); return; }
    if (step === 1 && !pickups.some(pickup => pickup.slug === current.pickupSlug)) { setError("만남 장소를 선택해 주세요."); return; }
    if (step < 2) { go(step + 1); return; }
    const valid = bookingSchema.safeParse({ ...current, nonMedicalConsent: true });
    if (!valid.success) {
      for (const issue of valid.error.issues) setFieldError(issue.path[0] as keyof Input, { message: issue.message });
      setError(valid.error.issues[0]?.message ?? "일정과 정보를 확인해 주세요.");
      return;
    }
    setBusy(true);
    try {
      setQuote(await api<Quote>("/api/pricing/quote", "POST", checked(quoteSchema, current)));
      go(3);
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  async function pay(values: Output) {
    if (!quote) return;
    setError(""); setBusy(true);
    try {
      let id = createdId;
      if (!id) {
        creationKey.current ||= crypto.randomUUID();
        const row = await api<{ id: string }>("/api/reservations", "POST", {
          ...values, creationKey: creationKey.current, expectedTotalKrw: quote.totalPriceKrw,
        });
        id = row.id;
        setCreatedId(id);
      }
      const result = await api<CheckoutResponse>("/api/reservations/" + id + "/pay", "POST");
      if (result.checkout) return openCheckout(id, result.checkout);
      router.push("/reservations/" + id);
      router.refresh();
    } catch (failure) {
      if (!createdId && failure instanceof ApiError && failure.code === "PRICE_CHANGED") {
        setQuote(null); go(2);
      }
      setError(errorText(failure)); setBusy(false);
    }
  }
  const submit = form.handleSubmit(pay, () => setError("동의 및 입력 내용을 확인해 주세요."));
  const course = packages.find(item => item.slug === getValues("serviceSlug"));
  const pickup = pickups.find(item => item.slug === getValues("pickupSlug"));
  const fieldError = (field: keyof Input) => errors[field] && <span className="form-error">{errors[field]?.message}</span>;

  if (!packages.length || !pickups.length) return <p className="panel">현재 예약 가능한 코스와 만남 장소를 준비 중입니다.</p>;
  return <form noValidate onSubmit={event => {
    if (step === 3) void submit(event);
    else { event.preventDefault(); void advance(); }
  }}>
    <ol className="steps" aria-label="예약 단계">{steps.map((label, index) =>
      <li key={label} aria-current={index === step ? "step" : undefined}><b>{index + 1}</b> {label}</li>)}</ol>
    <div className="panel stack-lg">
      <h2 ref={heading} tabIndex={-1}>{["동행 코스를 선택해 주세요", "어디에서 만날까요?", publicTest ? "방문 일정을 선택해 주세요" : "방문 일정과 환자 정보", "예상 요금과 동의"][step]}</h2>
      {step === 0 && <fieldset className="choice-grid">
        <legend className="sr-only">동행 코스</legend>
        {packages.map(item => <label className="choice" key={item.slug}>
          <input type="radio" value={item.slug} {...register("serviceSlug")} aria-label={item.name} />
          <strong>{item.name}</strong><p>{item.summary}</p><b>{durationLabel(item.durationMinutes)} · {won(item.basePriceKrw)}</b>
        </label>)}
      </fieldset>}
      {step === 1 && <fieldset className="choice-grid">
        <legend className="sr-only">만남 장소</legend>
        {pickups.map(item => <label className="choice" key={item.slug}>
          <input type="radio" value={item.slug} {...register("pickupSlug")} aria-label={item.name} />
          <strong>{item.name}</strong><p>{item.description}</p><b>{item.extraFeeKrw ? "+ " + won(item.extraFeeKrw) : "추가 요금 없음"}</b>
        </label>)}
      </fieldset>}
      {step === 2 && <>
        <div className="form-grid">
          <label className="field"><span>방문 날짜</span><input type="date" min={today} {...register("visitDate")} aria-invalid={!!errors.visitDate} />{fieldError("visitDate")}</label>
          <label className="field"><span>만남 시간</span><input type="time" {...register("meetTime")} aria-invalid={!!errors.meetTime} />{fieldError("meetTime")}</label>
          {!publicTest && <>
          <label className="field"><span>환자 이름</span><input maxLength={50} {...register("patientName")} aria-invalid={!!errors.patientName} />{fieldError("patientName")}</label>
          <label className="field"><span>환자 연령대 (선택)</span><select {...register("patientAgeGroup")}>
            {["", "19세 이하", "20~39세", "40~59세", "60~79세", "80세 이상"].map(group => <option key={group} value={group}>{group || "선택 안 함"}</option>)}
          </select></label>
          <label className="field"><span>보호자 이름</span><input maxLength={50} {...register("guardianName")} aria-invalid={!!errors.guardianName} />{fieldError("guardianName")}</label>
          <label className="field"><span>보호자 휴대전화 번호</span><input type="tel" autoComplete="tel-national" placeholder="010-0000-0000"
            {...register("guardianPhone")} aria-invalid={!!errors.guardianPhone} />{fieldError("guardianPhone")}</label>
          </>}
          <label className="field span-all"><span>동행 언어</span><select {...register("languagePreference")}>
            {Object.entries(LANGUAGES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
        </div>
        {publicTest ? <p className="field-hint">환자와 보호자 정보에는 예시값을 사용합니다.</p> : <fieldset>
          <legend>동행 요청 (선택)</legend>
          <label className="check"><input type="checkbox" {...register("wheelchairNeeded")} />휠체어 이동 보조 필요</label>
          <label className="check"><input type="checkbox" {...register("fastingCheckNeeded")} />의료진이 안내한 금식 여부 확인 요청</label>
          <label className="field"><span>매니저에게 전할 요청</span><textarea maxLength={500} {...register("memo")}
            placeholder="예. 이동할 때 계단을 피하고 싶어요." aria-invalid={!!errors.memo} />{fieldError("memo")}</label>
          <p className="field-hint">안내에 필요한 내용만 적어 주세요. 주민등록번호, 상세 병명과 처방 정보는 입력하지 마세요.</p>
          <label className="check"><input type="checkbox" {...register("sensitiveMemoConsent")} />
            동행 요청 처리를 위해 건강 관련 정보를 암호화해 동행 종료 후 90일까지 보관하는 데 동의합니다.
          </label>{fieldError("sensitiveMemoConsent")}
        </fieldset>}
      </>}
      {step === 3 && quote && <>
        <div className="stack"><strong>{course?.name} · {pickup?.name}</strong>
          <p className="muted">{getValues("visitDate")} · {getValues("meetTime")} ~ {quote.expectedEndTime}{quote.expectedEndTime < getValues("meetTime") && " (다음 날)"}</p>
        </div>
        <dl className="quote">
          <div><dt>기본 동행료</dt><dd>{won(quote.basePriceKrw)}</dd></div>
          <div><dt>픽업 추가 요금</dt><dd>{won(quote.pickupFeeKrw)}</dd></div>
          {!!quote.surchargeKrw && <div><dt>30% 할증 ({quote.surchargeReasons.join(" · ")})</dt><dd>{won(quote.surchargeKrw)}</dd></div>}
          {!!quote.discountKrw && <div><dt>할인</dt><dd>-{won(quote.discountKrw)}</dd></div>}
          <div className="total"><dt>예상 결제 금액</dt><dd>{won(quote.totalPriceKrw)}</dd></div>
        </dl>
        <p className="muted">15분 이상 연장 시 30분 단위로 {won(quote.extra30MinPriceKrw)}이 추가됩니다. {TRAVEL_NOTICE}</p>
        <details><summary className="back-link">예약 변경·취소 조건</summary><p>만남 24시간 전까지 무료입니다. 24시간 이내부터 5시간 전까지 15,000원, 5시간 미만이나 노쇼는 25,000원과 기본요금의 30% 중 큰 금액이 적용됩니다. 수수료는 예약 총액을 넘지 않습니다.</p></details>
        <Notice />
        <div><label className="check"><input type="checkbox" {...register("nonMedicalConsent")} />
          비의료 동행 서비스 범위와 예약 변경·취소 조건을 확인했으며 동의합니다. (필수)</label>{fieldError("nonMedicalConsent")}</div>
        {(demo || publicTest) && <p className="field-hint">테스트 결제에서 실제 요금이 청구되지 않습니다.</p>}
      </>}
      {createdId && <Link className="back-link" href={"/reservations/" + createdId}>결제 대기 예약 상세 보기</Link>}
      {error && <p role="alert" className="alert">{error}</p>}
    </div>
    <div className="wizard-actions">
      {step > 0 && !createdId && <button className="button button-outline" type="button" disabled={busy} onClick={() => {
        setError(""); clearErrors(); go(step - 1);
      }}><ArrowLeft size={18} aria-hidden="true" />이전</button>}
      <button className="button button-primary" type="submit" disabled={busy}>
        {busy ? "확인 중" : step === 3 ? (demo ? "데모 결제하기" : publicTest ? "테스트 결제하기" : "결제하기") : "다음"}
        <ArrowRight size={18} aria-hidden="true" />
      </button>
    </div>
  </form>;
}
