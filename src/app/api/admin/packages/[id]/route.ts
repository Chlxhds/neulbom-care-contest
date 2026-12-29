import { apiRoute, json, parse, type IdContext } from "@/lib/http";
import { entityId, packageSchema } from "@/lib/validation";
import { requireActor } from "@/services/auth";
import { updatePackage } from "@/services/management";

export const PATCH = apiRoute(async (req, { params }: IdContext) =>
  updatePackage(await requireActor("ADMIN"), parse((await params).id, entityId), await json(req, packageSchema)));
