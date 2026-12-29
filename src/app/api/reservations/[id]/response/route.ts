import { apiRoute, json, parse, type IdContext } from "@/lib/http";
import { entityId, responseSchema } from "@/lib/validation";
import { requireActor } from "@/services/auth";
import { managerResponse } from "@/services/management";

export const POST = apiRoute(async (req, { params }: IdContext) =>
  managerResponse(await requireActor("MANAGER"), parse((await params).id, entityId), (await json(req, responseSchema)).accept));
