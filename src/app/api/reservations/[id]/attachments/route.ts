import { apiRoute, json, parse, type IdContext } from "@/lib/http";
import { entityId, attachmentSchema } from "@/lib/validation";
import { requireActor } from "@/services/auth";
import { addAttachment } from "@/services/attachments";

export const POST = apiRoute(async (req, { params }: IdContext) =>
  addAttachment(await requireActor("MANAGER"), parse((await params).id, entityId), await json(req, attachmentSchema, 970000)));
