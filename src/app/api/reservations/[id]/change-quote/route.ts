import { apiRoute, json, parse, type IdContext } from "@/lib/http";
import { entityId, scheduleSchema } from "@/lib/validation";
import { requireActor } from "@/services/auth";
import { changePreview } from "@/services/reservations";

export const POST = apiRoute(async (req, { params }: IdContext) =>
  changePreview(await requireActor("CUSTOMER"), parse((await params).id, entityId), await json(req, scheduleSchema)));
