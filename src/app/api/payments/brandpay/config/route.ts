import { AppError } from "@/lib/errors";
import { apiRoute } from "@/lib/http";
import { requireActor } from "@/services/auth";
import { brandPayCustomerKey } from "@/services/toss-checkout";
import { tossConfig } from "@/services/toss-api";
import { usesToss } from "@/services/adapters";

export const GET = apiRoute(async () => {
  const actor = await requireActor("CUSTOMER");
  if (!usesToss()) throw new AppError(404, "BRANDPAY_DISABLED", "결제수단 등록이 비활성화되어 있습니다.");
  const { clientKey, brandpayRedirectUrl: redirectUrl } = tossConfig();
  if (!redirectUrl) throw new AppError(404, "BRANDPAY_DISABLED", "결제수단 등록이 비활성화되어 있습니다.");
  return { clientKey, customerKey: brandPayCustomerKey(actor), redirectUrl };
});
