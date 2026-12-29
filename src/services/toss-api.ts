import { createHash } from "node:crypto";
import { z } from "zod";
import { AppError } from "@/lib/errors";

const tossOrigin = "https://api.tosspayments.com";
const providerTimeoutMs = 8_000;

const cancellationSchema = z.object({
  cancelReason: z.string(),
  cancelAmount: z.number().int().positive(),
  transactionKey: z.string().min(1).max(64),
  cancelStatus: z.string(),
});
const paymentSchema = z.object({
  paymentKey: z.string().min(1).max(200),
  orderId: z.string().min(6).max(64),
  currency: z.literal("KRW"),
  totalAmount: z.number().int().nonnegative(),
  balanceAmount: z.number().int().nonnegative().optional(),
  status: z.enum(["READY", "IN_PROGRESS", "WAITING_FOR_DEPOSIT", "DONE", "CANCELED", "PARTIAL_CANCELED", "ABORTED", "EXPIRED"]),
  isPartialCancelable: z.boolean().optional(),
  cancels: z.array(cancellationSchema).nullish(),
});
const tokenSchema = z.object({
  accessToken: z.string().min(1).max(8192),
  refreshToken: z.string().min(1).max(8192),
  expiresIn: z.number().int().positive(),
  tokenType: z.string().regex(/^bearer$/i),
});

type Payment = z.infer<typeof paymentSchema>;
type ConfirmationRequest = { orderId: string; paymentKey: string; amountKrw: number; idempotencyKey: string };
type RefundRequest = { paymentKey: string; amountKrw: number; idempotencyKey: string; reason: string };

class TossHttpError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super("Toss Payments returned an error");
  }
}

export class TossRejected extends AppError {
  constructor(message = "결제 승인이 종료되었습니다. 새로 결제를 시도해 주세요.") {
    super(409, "TOSS_REJECTED", message);
  }
}

function configurationError() {
  return new AppError(503, "TOSS_TEST_CONFIGURATION", "토스페이먼츠 테스트 연동 설정을 확인해 주세요.");
}

function invalidResponse() {
  return new AppError(502, "TOSS_RESPONSE", "토스페이먼츠의 거래 응답을 확인할 수 없습니다.");
}

function providerPending() {
  return new AppError(503, "TOSS_PAYMENT_PENDING", "토스페이먼츠 결제 상태를 확인 중입니다. 잠시 후 다시 확인해 주세요.");
}

function secretKey() {
  const secret = process.env.TOSS_SECRET_KEY?.trim() ?? "";
  if (!/^test_gsk_[A-Za-z0-9_-]+$/.test(secret)) throw configurationError();
  return secret;
}

function brandpayRedirectUrl() {
  if (process.env.TOSS_BRANDPAY_ENABLED !== "true") return undefined;
  try {
    const origin = process.env.APP_ORIGIN;
    const url = new URL(origin ?? "");
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.origin !== origin || (url.protocol !== "https:" && !(local && url.protocol === "http:"))) {
      throw configurationError();
    }
    return new URL("/api/payments/brandpay/token", url).href;
  } catch {
    throw configurationError();
  }
}

export function tossConfig() {
  if (process.env.PAYMENT_PROVIDER !== "toss") throw configurationError();
  const clientKey = process.env.TOSS_CLIENT_KEY?.trim() ?? "";
  if (!/^test_gck_[A-Za-z0-9_-]+$/.test(clientKey)) throw configurationError();
  secretKey();
  return {
    clientKey,
    variantKey: process.env.TOSS_VARIANT_KEY?.trim() || undefined,
    agreementVariantKey: process.env.TOSS_AGREEMENT_VARIANT_KEY?.trim() || undefined,
    brandpayRedirectUrl: brandpayRedirectUrl(),
  };
}

async function tossRequest<T>(
  key: string,
  path: string,
  schema: z.ZodType<T>,
  mutation?: { body: Record<string, unknown>; idempotencyKey?: string },
): Promise<T> {
  const headers = new Headers({ Accept: "application/json", Authorization: "Basic " + Buffer.from(key + ":").toString("base64") });
  if (mutation) {
    headers.set("Content-Type", "application/json");
    if (mutation.idempotencyKey) headers.set("Idempotency-Key", mutation.idempotencyKey);
  }
  const response = await fetch(tossOrigin + path, {
    method: mutation ? "POST" : "GET",
    headers,
    body: mutation ? JSON.stringify(mutation.body) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(providerTimeoutMs),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = z.object({ code: z.string() }).safeParse(payload);
    throw new TossHttpError(response.status, error.success ? error.data.code : "");
  }
  const result = schema.safeParse(payload);
  if (!result.success) throw invalidResponse();
  return result.data;
}

function readPayment(key: string, paymentKey: string) {
  return tossRequest(key, "/v1/payments/" + encodeURIComponent(paymentKey), paymentSchema);
}

function approvedPayment(payment: Payment, expected: ConfirmationRequest) {
  if (payment.paymentKey !== expected.paymentKey || payment.orderId !== expected.orderId ||
      payment.totalAmount !== expected.amountKrw) throw invalidResponse();

  if (payment.status === "ABORTED" || payment.status === "EXPIRED" || payment.status === "CANCELED") {
    throw new TossRejected();
  }
  if (payment.status === "WAITING_FOR_DEPOSIT") {
    throw new AppError(409, "TOSS_AWAITING_DEPOSIT", "가상계좌 입금이 확인될 때까지 예약 결제가 완료되지 않습니다.");
  }
  if (payment.status !== "DONE") throw providerPending();
  return { paymentKey: payment.paymentKey, orderId: payment.orderId, amountKrw: payment.totalAmount };
}

const definitiveDeclines = new Set([
  "NOT_FOUND_PAYMENT",
  "NOT_FOUND_PAYMENT_SESSION",
  "REJECT_CARD_COMPANY",
  "REJECT_CARD_PAYMENT",
  "REJECT_ACCOUNT_PAYMENT",
  "INVALID_REJECT_CARD",
]);

export async function confirmToss(input: ConfirmationRequest) {
  const key = secretKey();
  let confirmationError: unknown;
  try {
    const payment = await tossRequest(key, "/v1/payments/confirm", paymentSchema, {
      body: { paymentKey: input.paymentKey, orderId: input.orderId, amount: input.amountKrw },
      idempotencyKey: input.idempotencyKey,
    });
    return approvedPayment(payment, input);
  } catch (error) {
    if (error instanceof TossRejected) throw error;
    confirmationError = error;
  }

  // A repeated request may return the original response even after the PG state changes.
  // The widget secret permits paymentKey lookup, while orderId lookup requires a different key.
  let latest: Payment;
  try {
    latest = await readPayment(key, input.paymentKey);
  } catch (error) {
    if (error instanceof TossHttpError && error.status === 404 && error.code === "NOT_FOUND_PAYMENT" &&
        confirmationError instanceof TossHttpError && confirmationError.status < 500 &&
        definitiveDeclines.has(confirmationError.code)) throw new TossRejected();
    if (confirmationError instanceof AppError) throw confirmationError;
    throw providerPending();
  }
  if (latest.paymentKey === input.paymentKey && latest.orderId !== input.orderId) {
    throw new TossRejected("주문 정보가 일치하지 않습니다. 새로 결제를 시도해 주세요.");
  }
  return approvedPayment(latest, input);
}

const refundReasons = new Set(["일정 변경", "예약 불필요", "매니저 사정", "운영자 취소", "기타"]);

function refundMarker(idempotencyKey: string) {
  return " [NB-" + createHash("sha256").update(idempotencyKey).digest("hex").slice(0, 32) + "]";
}

function recordedRefund(payment: Payment, input: RefundRequest, marker: string) {
  if (payment.paymentKey !== input.paymentKey) throw invalidResponse();
  const cancellations = payment.cancels?.filter(cancel => cancel.cancelReason.endsWith(marker)) ?? [];
  if (cancellations.length === 0) return undefined;
  const [cancel] = cancellations;
  if (cancellations.length !== 1 || cancel.cancelAmount !== input.amountKrw) throw invalidResponse();
  if (cancel.cancelStatus !== "DONE") {
    throw new AppError(503, "TOSS_REFUND_PENDING", "토스페이먼츠 환불 결과를 확인 중입니다. 잠시 후 다시 확인해 주세요.");
  }
  return { providerRef: cancel.transactionKey, amountKrw: cancel.cancelAmount };
}

function refundPending() {
  return new AppError(503, "TOSS_REFUND_PENDING", "토스페이먼츠 환불 결과를 확인 중입니다. 잠시 후 다시 확인해 주세요.");
}

export async function refundToss(input: RefundRequest) {
  const key = secretKey();
  const marker = refundMarker(input.idempotencyKey);
  let previous: Payment;
  try {
    previous = await readPayment(key, input.paymentKey);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw refundPending();
  }
  // The marker survives the vendor's 15-day idempotency window and selects this exact reversal.
  const previousRefund = recordedRefund(previous, input, marker);
  if (previousRefund) return previousRefund;

  if (previous.balanceAmount === undefined) throw invalidResponse();
  if (!["DONE", "PARTIAL_CANCELED"].includes(previous.status) || input.amountKrw > previous.balanceAmount ||
      (previous.isPartialCancelable === false && input.amountKrw !== previous.balanceAmount)) {
    throw new AppError(409, "TOSS_REFUND_UNAVAILABLE", "토스페이먼츠에서 환불 가능한 금액과 결제수단을 확인해 주세요.");
  }

  try {
    const result = await tossRequest(key, "/v1/payments/" + encodeURIComponent(input.paymentKey) + "/cancel", paymentSchema, {
      body: {
        cancelReason: (refundReasons.has(input.reason) ? input.reason : "예약 결제 취소") + marker,
        cancelAmount: input.amountKrw,
      },
      idempotencyKey: input.idempotencyKey,
    });
    const refund = recordedRefund(result, input, marker);
    if (refund) return refund;
  } catch (error) {
    if (error instanceof AppError && error.code === "TOSS_REFUND_PENDING") throw error;
    // A transport failure or an already-cancelled response can follow a successful refund.
  }

  let latest: Payment;
  try {
    latest = await readPayment(key, input.paymentKey);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw refundPending();
  }
  const refund = recordedRefund(latest, input, marker);
  if (!refund) throw refundPending();
  return refund;
}

export async function brandPayToken({ code, customerKey }: { code: string; customerKey: string }) {
  if (!tossConfig().brandpayRedirectUrl) throw configurationError();
  const key = secretKey();
  try {
    const { accessToken, refreshToken, expiresIn } = await tossRequest(
      key, "/v1/brandpay/authorizations/access-token", tokenSchema,
      { body: { code, customerKey, grantType: "AuthorizationCode" } },
    );
    return { accessToken, refreshToken, expiresIn };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(502, "TOSS_BRANDPAY_AUTH", "브랜드페이 인증을 완료할 수 없습니다. 잠시 후 다시 시도해 주세요.");
  }
}
