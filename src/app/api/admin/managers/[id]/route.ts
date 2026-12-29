import { apiRoute, json, parse, type IdContext } from "@/lib/http";
import { entityId, managerSchema } from "@/lib/validation";
import { requireActor } from "@/services/auth";
import { updateManager } from "@/services/management";

export const PATCH = apiRoute(async (req, { params }: IdContext) =>
  updateManager(await requireActor("ADMIN"), parse((await params).id, entityId), await json(req, managerSchema)));
