import { apiRoute } from "@/lib/http";
import { logout, requireActor } from "@/services/auth";

export const POST = apiRoute(async () => {
  await requireActor();
  return logout();
});
