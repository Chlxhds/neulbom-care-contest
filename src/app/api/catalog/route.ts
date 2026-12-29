import { apiRoute } from "@/lib/http";
import { catalog } from "@/services/catalog";

export const GET = apiRoute(async () => catalog());
