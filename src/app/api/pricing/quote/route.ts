import { apiRoute, json } from "@/lib/http";
import { quoteSchema } from "@/lib/validation";
import { quoteFor } from "@/services/catalog";

export const POST = apiRoute(async req => {
  const { quote, service } = await quoteFor(await json(req, quoteSchema));
  return { ...quote, extra30MinPriceKrw: service.extra30MinPriceKrw };
});
