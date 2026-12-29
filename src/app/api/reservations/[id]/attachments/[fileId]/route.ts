import { apiRoute, parse } from "@/lib/http";
import { entityId } from "@/lib/validation";
import { requireActor } from "@/services/auth";
import { openAttachment, removeAttachment } from "@/services/attachments";

type Context = { params: Promise<{ id: string; fileId: string }> };
export const GET = apiRoute(async (_req, { params }: Context) => {
  const { id, fileId } = await params;
  const image = await openAttachment(await requireActor(), parse(id, entityId), parse(fileId, entityId));
  return new Response(new Uint8Array(image.buffer), { headers: {
    "Content-Type": image.contentType, "Cache-Control": "private, no-store", "Content-Disposition": "inline",
  } });
});
export const DELETE = apiRoute(async (_req, { params }: Context) => {
  const { id, fileId } = await params;
  return removeAttachment(await requireActor(), parse(id, entityId), parse(fileId, entityId));
});
