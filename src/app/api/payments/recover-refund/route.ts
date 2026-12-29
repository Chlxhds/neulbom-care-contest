import { z } from "zod";
import { apiRoute, json } from "@/lib/http";
import { entityId } from "@/lib/validation";
import { requireActor } from "@/services/auth";
import { recoverRefund } from "@/services/reservations";

export const POST = apiRoute(async req =>
  recoverRefund(await requireActor(), (await json(req, z.object({ reservationId: entityId }))).reservationId));
