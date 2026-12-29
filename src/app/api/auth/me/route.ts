import { apiRoute } from "@/lib/http";
import { requireActor } from "@/services/auth";

export const GET = apiRoute(async () => requireActor());
