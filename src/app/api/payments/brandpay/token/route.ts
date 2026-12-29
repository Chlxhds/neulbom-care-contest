import { db } from "@/lib/db";
import { forbidden } from "@/lib/errors";
import { apiRoute, parse } from "@/lib/http";
import { equal, seal } from "@/lib/security";
import { requireActor } from "@/services/auth";
import { brandPayCustomerKey, brandPayTokenSchema } from "@/services/toss-checkout";
import { brandPayToken, tossConfig } from "@/services/toss-api";
import { usesToss } from "@/services/adapters";

export const GET = apiRoute(async req => {
  const actor = await requireActor("CUSTOMER");
  const requestUrl = new URL(req.url);
  const { code, customerKey } = parse(Object.fromEntries(requestUrl.searchParams), brandPayTokenSchema);
  if (!usesToss() || !tossConfig().brandpayRedirectUrl || !equal(customerKey, brandPayCustomerKey(actor))) throw forbidden();
  if (req.headers.get("sec-fetch-site") === "cross-site") throw forbidden();
  const tokens = await brandPayToken({ code, customerKey });
  const data = { accessToken: seal(tokens.accessToken, actor.id + ":brandpay-access"),
    refreshToken: seal(tokens.refreshToken, actor.id + ":brandpay-refresh"),
    expiresAt: new Date(Date.now() + tokens.expiresIn * 1000) };
  await db.brandPayCredential.upsert({ where: { userId: actor.id }, create: { userId: actor.id, ...data }, update: data });
  return { ok: true };
});
