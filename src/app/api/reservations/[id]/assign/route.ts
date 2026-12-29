import { apiRoute, json, parse, type IdContext } from "@/lib/http";
import { entityId, assignSchema } from "@/lib/validation";
import { requireActor } from "@/services/auth";
import { assignManager } from "@/services/management";

export const POST = apiRoute(async (req, { params }: IdContext) =>
  assignManager(await requireActor("ADMIN"), parse((await params).id, entityId), (await json(req, assignSchema)).managerId));
