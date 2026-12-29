import { ApiError } from "./client-api";

type Widget = { destroy(): Promise<void> | void };
type WidgetContainer = { selector: string; variantKey?: string };
type PaymentRequest = { orderId: string; orderName: string; successUrl: string; failUrl: string };
type WidgetOptions = { customerKey: string; brandpay?: { redirectUrl: string } };

export type TossWidgets = {
  setAmount(amount: { value: number; currency: "KRW" }): Promise<void>;
  renderPaymentMethods(options: WidgetContainer): Promise<Widget>;
  renderAgreement(options: WidgetContainer): Promise<Widget>;
  requestPayment(request: PaymentRequest): Promise<unknown>;
};

export type TossBrandPay = {
  addPaymentMethod(): Promise<unknown>;
  openSettings(): Promise<unknown>;
};

type TossPayments = (clientKey: string) => {
  widgets(options: WidgetOptions): TossWidgets;
  brandpay(options: { customerKey: string; redirectUrl: string }): TossBrandPay;
};

declare global {
  interface Window { TossPayments?: TossPayments }
}

let sdk: Promise<TossPayments> | undefined;

export function loadTossSdk() {
  if (window.TossPayments) return Promise.resolve(window.TossPayments);
  if (sdk) return sdk;
  sdk = new Promise<TossPayments>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://js.tosspayments.com/v2/standard";
    script.async = true;
    script.referrerPolicy = "no-referrer";

    function fail() {
      window.clearTimeout(timer);
      script.remove();
      sdk = undefined;
      reject(new ApiError("토스페이먼츠 연결에 실패했습니다. 잠시 후 다시 시도해 주세요."));
    }

    const timer = window.setTimeout(fail, 15_000);
    script.addEventListener("load", () => {
      if (!window.TossPayments) return fail();
      window.clearTimeout(timer);
      resolve(window.TossPayments);
    }, { once: true });
    script.addEventListener("error", fail, { once: true });
    document.head.append(script);
  });
  return sdk;
}

export function sameOriginRedirect(value: string) {
  const url = new URL(value, window.location.origin);
  if (url.origin !== window.location.origin || url.pathname !== "/api/payments/brandpay/token") {
    throw new ApiError("결제수단 등록 주소를 확인해 주세요.");
  }
  return url.href;
}

export function tossErrorText(error: unknown, fallback: string) {
  if (error instanceof ApiError) return error.message;
  const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
  if (code === "USER_CANCEL" || code === "PAY_PROCESS_CANCELED") return "진행을 취소했습니다.";
  if (code === "REQUIRED_TERMS_NOT_AGREED") return "토스페이먼츠 필수 약관을 확인하고 동의해 주세요.";
  return fallback;
}
