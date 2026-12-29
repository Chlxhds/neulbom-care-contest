import { after } from "next/server";
import { apiRoute, json, result } from "@/lib/http";
import { bookingSchema } from "@/lib/validation";
import { requireActor } from "@/services/auth";
import { requestKakaoSelfDispatch, usesRequestKakaoSelfDispatch } from "@/services/kakao-self-request-dispatch";
import { reservationList } from "@/services/reservation-read";
import { createReservation } from "@/services/reservations";

export const GET = apiRoute(async () => reservationList(await requireActor()));
export const POST = apiRoute(async req => {
  const reservation = await createReservation(await requireActor("CUSTOMER"), await json(req, bookingSchema));
  if (usesRequestKakaoSelfDispatch()) after(requestKakaoSelfDispatch);
  return result(reservation, 201);
});
