import { apiRoute, json } from "@/lib/http";
import { requireActor } from "@/services/auth";
import { confirmCheckout, confirmSchema } from "@/services/toss-checkout";

export const POST = apiRoute(async req => confirmCheckout(await requireActor("CUSTOMER"), await json(req, confirmSchema)));
