import { z } from "zod";
import { apiRoute, json } from "@/lib/http";
import { entityId } from "@/lib/validation";
import { requireActor } from "@/services/auth";
import { recoverCheckout } from "@/services/toss-checkout";

export const POST = apiRoute(async req =>
  recoverCheckout(await requireActor("CUSTOMER"), (await json(req, z.object({ reservationId: entityId }))).reservationId));
