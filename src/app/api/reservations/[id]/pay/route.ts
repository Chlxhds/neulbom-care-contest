import { apiRoute, parse, type IdContext } from "@/lib/http";
import { entityId } from "@/lib/validation";
import { requireActor } from "@/services/auth";
import { payReservation } from "@/services/reservations";

export const POST = apiRoute(async (_req, { params }: IdContext) =>
  payReservation(await requireActor("CUSTOMER"), parse((await params).id, entityId)));
