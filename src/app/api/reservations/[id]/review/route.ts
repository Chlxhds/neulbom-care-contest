import { apiRoute, json, parse, type IdContext } from "@/lib/http";
import { entityId, reviewSchema } from "@/lib/validation";
import { requireActor } from "@/services/auth";
import { saveReview } from "@/services/companion";

export const POST = apiRoute(async (req, { params }: IdContext) =>
  saveReview(await requireActor("CUSTOMER"), parse((await params).id, entityId), await json(req, reviewSchema)));
