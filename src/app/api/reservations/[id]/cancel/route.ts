import { apiRoute, json, parse, type IdContext } from "@/lib/http";
import { cancelSchema, entityId } from "@/lib/validation";
import { requireActor } from "@/services/auth";
import { cancelReservation, cancellationPreview } from "@/services/reservations";

export const GET = apiRoute(async (_req, { params }: IdContext) =>
  cancellationPreview(await requireActor(), parse((await params).id, entityId)));
export const POST = apiRoute(async (req, { params }: IdContext) =>
  cancelReservation(await requireActor(), parse((await params).id, entityId), await json(req, cancelSchema)));
