import { isIP } from "node:net";

const config = process.env;
const requestDispatch = config.KAKAO_SELF_DISPATCH_MODE === "request";
const validKakaoSettings = requestDispatch
  ? /^[a-f0-9]{64}$/i.test(config.KAKAO_SELF_STORAGE_KEY ?? "")
  : !config.KAKAO_SELF_DISPATCH_MODE && !config.KAKAO_SELF_STORAGE_KEY;
let origin;
try {
  origin = new URL(config.APP_ORIGIN);
} catch {
  // The validation below reports the setting without logging its value.
}

const valid = config.APP_MODE === "public-test" && origin?.protocol === "https:" &&
  origin.origin === config.APP_ORIGIN && origin.hostname.includes(".") && !isIP(origin.hostname) &&
  /^[A-Za-z0-9_-]{32,64}$/.test(config.PUBLIC_TEST_INVITE ?? "") &&
  config.PAYMENT_PROVIDER === "toss" && /^test_gck_[A-Za-z0-9_-]+$/.test(config.TOSS_CLIENT_KEY ?? "") &&
  /^test_gsk_[A-Za-z0-9_-]+$/.test(config.TOSS_SECRET_KEY ?? "") && config.TOSS_BRANDPAY_ENABLED !== "true" &&
  config.NOTIFICATION_PROVIDER === "db" && config.KAKAO_SELF_BOOKINGS_ENABLED === "true" &&
  validKakaoSettings && !config.KAKAO_SELF_CONNECTION_IMPORT &&
  /^[a-f0-9]{64}$/i.test(config.AUTH_KEY ?? "") && /^[a-f0-9]{64}$/i.test(config.MEMO_KEY ?? "") &&
  Boolean(config.DATABASE_URL);

if (!valid) {
  console.error("공개 테스트의 HTTPS 주소, 초대 코드, DB, 토스 테스트 키와 알림 설정을 확인해 주세요.");
  process.exitCode = 1;
}
