import { z } from "zod";
import { db } from "@/lib/db";
import { isPublicTest, seal, unseal } from "@/lib/security";

const connectionId = "booking-alerts";
const encryptionKey = "KAKAO_SELF_STORAGE_KEY";
const oauthTokenUrl = "https://kauth.kakao.com/oauth/token";
const memoUrl = "https://kapi.kakao.com/v2/api/talk/memo/default/send";

export const kakaoAppKeys = z.object({
  clientId: z.string().trim().regex(/^[A-Za-z0-9_-]{10,128}$/),
  clientSecret: z.string().trim().regex(/^[A-Za-z0-9_-]{10,128}$/),
});
type AppKeys = z.infer<typeof kakaoAppKeys>;

const credentialSchema = kakaoAppKeys.extend({ accessToken: z.string().min(1), refreshToken: z.string().min(1) });
type Credential = z.infer<typeof credentialSchema>;

const tokenSchema = z.object({
  access_token: z.string().min(1), expires_in: z.number().int().positive(),
  refresh_token: z.string().min(1).optional(), scope: z.string().optional(),
});

async function requestToken(keys: AppKeys, grant: Record<string, string>) {
  const reply = await fetch(oauthTokenUrl, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ client_id: keys.clientId, client_secret: keys.clientSecret, ...grant }),
  });
  const body: unknown = await reply.json().catch(() => null);
  const token = tokenSchema.safeParse(body);
  if (!reply.ok || !token.success) throw new Error("KAKAO_TOKEN_REQUEST_FAILED");
  return token.data;
}

function encryptedCredential(credential: Credential, expiresIn: number) {
  return {
    credential: seal(JSON.stringify(credential), connectionId, encryptionKey),
    accessExpiresAt: new Date(Date.now() + expiresIn * 1000),
  };
}

export async function connectKakaoSelf(keys: AppKeys, code: string, redirectUri: string) {
  const token = await requestToken(keys, { grant_type: "authorization_code", code, redirect_uri: redirectUri });
  if (!token.refresh_token || !token.scope?.split(/\s+/).includes("talk_message")) {
    throw new Error("KAKAO_TALK_MESSAGE_CONSENT_REQUIRED");
  }
  const data = encryptedCredential({ ...keys, accessToken: token.access_token, refreshToken: token.refresh_token }, token.expires_in);
  await db.kakaoSelfConnection.upsert({ where: { id: connectionId }, create: { id: connectionId, ...data }, update: data });
}

export async function importKakaoSelfConnection(value: string, connectionDb = db) {
  const record = z.object({ credential: z.string().min(1).max(16_384), accessExpiresAt: z.iso.datetime() }).parse(JSON.parse(value));
  const credential = unseal(record.credential, connectionId, encryptionKey);
  credentialSchema.parse(JSON.parse(credential ?? "null"));
  await connectionDb.kakaoSelfConnection.upsert({
    where: { id: connectionId },
    create: { id: connectionId, credential: record.credential, accessExpiresAt: new Date(record.accessExpiresAt) },
    update: {},
  });
}

export async function kakaoSelfAccessToken(connectionDb = db) {
  return connectionDb.$transaction(async tx => {
    // Serialize refreshes so a rotated refresh token is never overwritten by another worker.
    await tx.$queryRaw`SELECT id FROM "KakaoSelfConnection" WHERE id = ${connectionId} FOR UPDATE`;
    const connection = await tx.kakaoSelfConnection.findUnique({ where: { id: connectionId } });
    if (!connection) return null;
    const current = credentialSchema.parse(JSON.parse(unseal(connection.credential, connectionId, encryptionKey)!));
    if (connection.accessExpiresAt.getTime() > Date.now() + 60_000) return current.accessToken;
    const token = await requestToken(current, { grant_type: "refresh_token", refresh_token: current.refreshToken });
    const next = { ...current, accessToken: token.access_token, refreshToken: token.refresh_token ?? current.refreshToken };
    await tx.kakaoSelfConnection.update({ where: { id: connectionId }, data: encryptedCredential(next, token.expires_in) });
    return next.accessToken;
  }, { timeout: 15_000 });
}

export async function sendKakaoBookingMemo(accessToken: string, bookingCode: string, request = fetch) {
  const template = {
    object_type: "text",
    text: (isPublicTest() ? "[늘봄 케어 동행 테스트]" : "[늘봄 케어 동행]") + " 새 예약이 접수되었습니다.\n예약번호 " + bookingCode,
    link: {},
  };
  try {
    const reply = await request(memoUrl, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000),
      headers: { Authorization: "Bearer " + accessToken },
      body: new URLSearchParams({ template_object: JSON.stringify(template) }),
    });
    const body: unknown = await reply.json().catch(() => null);
    const result = z.object({ result_code: z.number().int() }).safeParse(body);
    if (reply.ok && result.success && result.data.result_code === 0) return { status: "SENT", lastErrorCode: null } as const;
    if (reply.status === 429) return { status: "PENDING", lastErrorCode: "KAKAO_HTTP_429" } as const;
    if (reply.status >= 400 && reply.status < 500 && reply.status !== 408) {
      return { status: "FAILED", lastErrorCode: "KAKAO_HTTP_" + reply.status } as const;
    }
    return { status: "NEEDS_REVIEW", lastErrorCode: "KAKAO_RESULT_UNCONFIRMED" } as const;
  } catch {
    return { status: "NEEDS_REVIEW", lastErrorCode: "KAKAO_RESULT_UNCONFIRMED" } as const;
  }
}
