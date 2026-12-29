import { z } from "zod";
import { ApiError } from "./client-api";

const checkoutSchema = z.object({
  orderId: z.string().regex(/^[a-zA-Z0-9_=-]{10,64}$/),
  amountKrw: z.number().int().positive(),
  orderName: z.string().min(1).max(100),
  clientKey: z.string().startsWith("test_"),
  customerKey: z.string().min(22).max(255),
  variantKey: z.string().min(1).optional(),
  agreementVariantKey: z.string().min(1).optional(),
  brandpayRedirectUrl: z.string().min(1).optional(),
});

export type TossCheckout = z.infer<typeof checkoutSchema>;
export type CheckoutResponse = { checkout?: TossCheckout };

function storageKey(reservationId: string) {
  return "neulbom-toss-checkout:" + reservationId;
}

export function openCheckout(reservationId: string, checkout: TossCheckout) {
  const configuration = checkoutSchema.safeParse(checkout);
  if (!configuration.success) throw new ApiError("결제 설정을 확인할 수 없습니다.");
  try {
    sessionStorage.setItem(storageKey(reservationId), JSON.stringify(configuration.data));
  } catch {
    throw new ApiError("결제 정보 저장이 제한되어 있습니다. 브라우저의 사이트 저장 설정을 확인해 주세요.");
  }
  window.location.assign("/payments/checkout?reservation=" + encodeURIComponent(reservationId));
}

export function readCheckout(reservationId: string) {
  try {
    const checkout = checkoutSchema.safeParse(JSON.parse(sessionStorage.getItem(storageKey(reservationId)) ?? "null"));
    return checkout.success ? checkout.data : null;
  } catch {
    return null;
  }
}

export function clearCheckout(reservationId: string) {
  try { sessionStorage.removeItem(storageKey(reservationId)); } catch { /* Site storage is optional here. */ }
}
