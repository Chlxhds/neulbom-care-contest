import { apiRoute, json, parse, type IdContext } from "@/lib/http";
import { entityId, timelineSchema } from "@/lib/validation";
import { requireActor } from "@/services/auth";
import { updateTimeline } from "@/services/companion";

export const POST = apiRoute(async (req, { params }: IdContext) =>
  updateTimeline(await requireActor("MANAGER"), parse((await params).id, entityId), await json(req, timelineSchema)));
