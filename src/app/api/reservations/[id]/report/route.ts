import { apiRoute, json, parse, type IdContext } from "@/lib/http";
import { entityId, reportSchema } from "@/lib/validation";
import { requireActor } from "@/services/auth";
import { saveReport } from "@/services/companion";

export const PUT = apiRoute(async (req, { params }: IdContext) =>
  saveReport(await requireActor("MANAGER"), parse((await params).id, entityId), await json(req, reportSchema)));
