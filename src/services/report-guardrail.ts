const rules = [
  { pattern: /암\s*(?:으로\s*)?(?:확진|진단됨|이라고\s*확정)/iu, label: "암 확진 등 진단을 단정하는 표현" },
  { pattern: /(?:복용|투약)\s*(?:을\s*)?(?:중단|금지|하지\s*마)/iu, label: "복용 중단을 지시하는 표현" },
  { pattern: /(?:약\s*)?(?:용량|복용량|투약량)\s*(?:을\s*)?(?:줄이|늘리|변경|조절|감량|증량)/iu, label: "약 용량 변경을 지시하는 표현" },
  { pattern: /처방\s*(?:을\s*)?(?:바꾸|변경하|취소하)/iu, label: "처방 변경을 지시하는 표현" },
];

export function reportWarnings(values: (string | null | undefined)[]) {
  const text = values.map(value => value?.normalize("NFKC").replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, "") ?? "").join("\n");
  return rules.filter(rule => rule.pattern.test(text)).map(rule => rule.label);
}
