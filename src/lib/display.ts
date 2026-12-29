export const NON_MEDICAL_NOTICE =
  "본 서비스는 의료행위(진단·처치·처방 변경·의학적 판단)가 아닌 비의료 동행·동선 안내·수납/약국 보조·설명 기록 전달 서비스입니다.";
export const TRAVEL_NOTICE = "택시·대중교통 이용료는 예약 결제와 별도로 실제 이용 금액을 부담합니다.";
export const won = (value: number) => new Intl.NumberFormat("ko-KR").format(value) + "원";
export const durationLabel = (minutes: number) =>
  [Math.floor(minutes / 60) ? Math.floor(minutes / 60) + "시간" : "", minutes % 60 ? minutes % 60 + "분" : ""]
    .filter(Boolean).join(" ");

export function maskPhone(phone: string) {
  return phone.length === 11 ? phone.slice(0, 3) + "-****-" + phone.slice(-4) : "****";
}

export const STATUS_LABEL: Record<string, string> = {
  PENDING_PAYMENT: "결제 대기", REQUESTED: "배정 대기", ASSIGNED: "매니저 배정",
  IN_PROGRESS: "동행 중", COMPLETED: "동행 완료", CANCELLED: "예약 취소", REFUNDED: "환불 완료",
};
export const PAYMENT_LABEL: Record<string, string> = {
  UNPAID: "미결제", PAID: "결제 완료", PARTIAL_REFUNDED: "부분 환불", REFUNDED: "전액 환불",
};
export const LANGUAGES = { ko: "한국어", en: "영어", zh: "중국어" } as const;
export const DEMO_ACCOUNTS = [
  { role: "CUSTOMER", label: "고객", account: "01000001001", display: "010-0000-1001", name: "김봄이" },
  { role: "MANAGER", label: "매니저", account: "01000002001", display: "010-0000-2001", name: "박선영" },
  { role: "ADMIN", label: "운영자", account: "01000003001", display: "010-0000-3001", name: "늘봄 운영팀" },
] as const;
