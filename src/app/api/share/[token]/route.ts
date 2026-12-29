import { apiRoute } from "@/lib/http";
import { sharedTimeline } from "@/services/sharing";

export const GET = apiRoute(async (_req, { params }: { params: Promise<{ token: string }> }) =>
  sharedTimeline((await params).token));
