import { apiRoute, json, parse, type IdContext } from "@/lib/http";
import { changeSchema, entityId } from "@/lib/validation";
import { requireActor } from "@/services/auth";
import { reservationDetail } from "@/services/reservation-read";
import { changeReservation } from "@/services/reservations";

export const GET = apiRoute(async (_req, { params }: IdContext) =>
  reservationDetail(await requireActor(), parse((await params).id, entityId)));
export const PATCH = apiRoute(async (req, { params }: IdContext) =>
  changeReservation(await requireActor("CUSTOMER"), parse((await params).id, entityId), await json(req, changeSchema)));
