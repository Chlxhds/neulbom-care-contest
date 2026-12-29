import { apiRoute } from "@/lib/http";
import { requireActor } from "@/services/auth";
import { adminOverview } from "@/services/management";

export const GET = apiRoute(async () => adminOverview(await requireActor("ADMIN")));
