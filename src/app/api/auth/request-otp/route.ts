import { apiRoute, json } from "@/lib/http";
import { phoneSchema } from "@/lib/validation";
import { requestOtp } from "@/services/auth";

export const POST = apiRoute(async req => requestOtp((await json(req, phoneSchema)).phone));
