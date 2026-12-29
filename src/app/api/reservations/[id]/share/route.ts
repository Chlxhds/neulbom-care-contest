import { apiRoute, parse, type IdContext } from "@/lib/http";
import { entityId } from "@/lib/validation";
import { requireActor } from "@/services/auth";
import { createShare, revokeShare } from "@/services/sharing";

export const POST = apiRoute(async (_req, { params }: IdContext) =>
  createShare(await requireActor("CUSTOMER"), parse((await params).id, entityId)));
export const DELETE = apiRoute(async (_req, { params }: IdContext) =>
  revokeShare(await requireActor("CUSTOMER"), parse((await params).id, entityId)));
