import { z } from "zod";
import { apiRoute, json } from "@/lib/http";
import { joinPublicTest } from "@/services/auth";

const inviteSchema = z.object({ invite: z.string().regex(/^[A-Za-z0-9_-]{32,64}$/) });

export const POST = apiRoute(async (request: Request) => joinPublicTest((await json(request, inviteSchema)).invite));
