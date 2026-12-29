export const STEPS = [
  { key: "MEETING_DONE", title: "만남 완료", message: "약속한 장소에서 동행을 시작했습니다." },
  { key: "CHECKIN_ASSIST", title: "접수 · 문진표 작성 보조", message: "접수와 필요한 서류 작성 안내를 도왔습니다." },
  { key: "WAITING", title: "검사·진료 대기 중", message: "검사 또는 진료 순서를 기다리고 있습니다." },
  { key: "RECOVERY_MEMO", title: "회복 확인 · 진료 설명 메모", message: "진료 후 이동을 돕고 의료진 안내를 정리했습니다." },
  { key: "PAYMENT_PHARMACY", title: "수납 · 처방약 수령", message: "원무 수납과 약국 이용을 도왔습니다." },
  { key: "ESCORT_DONE", title: "귀가 배웅 완료", message: "귀가 동선을 안내하고 동행을 마쳤습니다." },
] as const;
