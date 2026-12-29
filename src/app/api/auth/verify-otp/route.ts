import { apiRoute, json } from "@/lib/http";
import { otpSchema } from "@/lib/validation";
import { verifyOtp } from "@/services/auth";

export const POST = apiRoute(async req => {
  const { phone, code } = await json(req, otpSchema);
  return verifyOtp(phone, code);
});
