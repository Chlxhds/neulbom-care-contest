import { randomBytes, randomInt } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { atomic, db } from "@/lib/db";
import { AppError, forbidden } from "@/lib/errors";
import { maskPhone } from "@/lib/display";
import { equal, isDemo, isPublicTest, mac, sha256 } from "@/lib/security";
import { HOUR, MINUTE } from "@/lib/time";

const SESSION_COOKIE = "neulbom_session";
const SESSION_AGE = 12 * HOUR;
const accountSelect = { id: true, name: true, role: true, phone: true, managerProfile: { select: { id: true } } } as const;
export type Actor = { id: string; role: Role; name: string; phoneMasked: string; managerId: string | null };

function demoCode() {
  if (!isDemo() || !/^\d{6}$/.test(process.env.MOCK_OTP ?? "")) {
    throw new AppError(503, "OTP_UNAVAILABLE", "문자 인증 연동을 준비하고 있습니다.");
  }
  return process.env.MOCK_OTP as string;
}

export async function requestOtp(phone: string) {
  const code = demoCode();
  const now = new Date();
  const phoneHash = mac("otp-phone:" + phone);
  await atomic(async tx => {
    const existing = await tx.otpChallenge.findUnique({ where: { phoneHash } });
    const sameWindow = existing && +now - +existing.windowStart < HOUR;
    if (existing && (+now - +existing.lastSentAt < 45_000 || (sameWindow && existing.sentCount >= 5))) {
      throw new AppError(429, "OTP_RATE_LIMIT", "인증번호를 여러 번 요청했습니다. 잠시 뒤 다시 요청해 주세요.");
    }
    const data = {
      codeHash: mac("otp-code:" + phoneHash + ":" + code), attempts: 0,
      sentCount: sameWindow ? existing.sentCount + 1 : 1,
      windowStart: sameWindow ? existing.windowStart : now,
      lastSentAt: now, consumedAt: null, expiresAt: new Date(+now + 5 * MINUTE),
    };
    await tx.otpChallenge.upsert({ where: { phoneHash }, create: { phoneHash, ...data }, update: data });
  });
  return { expiresInSeconds: 300 };
}

export async function verifyOtp(phone: string, code: string) {
  demoCode();
  const phoneHash = mac("otp-phone:" + phone);
  const now = new Date();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(+now + SESSION_AGE);
  const user = await atomic(async tx => {
    const challenge = await tx.otpChallenge.findUnique({ where: { phoneHash } });
    if (!challenge || challenge.consumedAt || challenge.expiresAt <= now || challenge.attempts >= 5) return null;
    if (!equal(mac("otp-code:" + phoneHash + ":" + code), challenge.codeHash)) {
      await tx.otpChallenge.update({ where: { phoneHash }, data: { attempts: { increment: 1 } } });
      return null;
    }
    await tx.otpChallenge.update({ where: { phoneHash }, data: { consumedAt: now } });
    const account = await tx.user.upsert({
      where: { phone }, update: {}, create: { name: "고객", phone, role: "CUSTOMER" }, select: { id: true, role: true },
    });
    await tx.session.create({ data: { tokenHash: sha256(token), userId: account.id, expiresAt } });
    return account;
  });
  if (!user) throw new AppError(400, "INVALID_OTP", "인증번호가 올바르지 않거나 만료되었습니다. 번호를 확인하거나 다시 요청해 주세요.");
  await bindSession(token, expiresAt);
  return { role: user.role };
}

async function bindSession(token: string, expiresAt: Date) {
  const jar = await cookies();
  const previous = jar.get(SESSION_COOKIE)?.value;
  if (previous) await db.session.deleteMany({ where: { tokenHash: sha256(previous) } });
  jar.set(SESSION_COOKIE, token, { secure: !isDemo(), httpOnly: true, sameSite: "lax", path: "/", expires: expiresAt });
}

export async function joinPublicTest(invite: string) {
  const expected = process.env.PUBLIC_TEST_INVITE ?? "";
  if (!isPublicTest() || !/^[A-Za-z0-9_-]{32,64}$/.test(expected) || !equal(invite, expected)) {
    throw new AppError(403, "TEST_INVITE_REQUIRED", "공유받은 테스트 초대 링크를 다시 열어 주세요.");
  }
  if ((await sessionActor())?.role === "CUSTOMER") return { role: "CUSTOMER" as const };
  const now = new Date();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(+now + SESSION_AGE);
  await atomic(async tx => {
    const recent = await tx.user.count({ where: { createdAt: { gte: new Date(+now - HOUR) } } });
    if (recent >= 60) throw new AppError(429, "TEST_LIMIT", "테스트 접속이 일시적으로 많습니다. 잠시 후 다시 시도해 주세요.");
    const phone = "0100000" + String(randomInt(10_000)).padStart(4, "0");
    await tx.user.create({ data: {
      name: "테스트 고객", phone, role: "CUSTOMER", sessions: { create: { tokenHash: sha256(token), expiresAt } },
    } });
  });
  await bindSession(token, expiresAt);
  return { role: "CUSTOMER" as const };
}

export async function sessionActor(): Promise<Actor | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: sha256(token) }, select: { expiresAt: true, user: { select: accountSelect } },
  });
  if (!session || session.expiresAt <= new Date()) return null;
  const { id, name, role, phone, managerProfile } = session.user;
  if (isPublicTest() && role !== "CUSTOMER") return null;
  return { id, name, role, phoneMasked: maskPhone(phone), managerId: managerProfile?.id ?? null };
}

export async function requireActor(role?: Role) {
  const actor = await sessionActor();
  if (!actor) throw new AppError(401, "SIGN_IN", "휴대전화로 로그인해 주세요.");
  if (role && actor.role !== role) throw forbidden();
  return actor;
}

export async function pageActor(path: string, role?: Role) {
  const actor = await sessionActor();
  if (!actor) redirect("/login?next=" + encodeURIComponent(path));
  if (role && actor.role !== role) redirect(homeForRole(actor.role));
  return actor;
}

export function homeForRole(role: Role) {
  return { CUSTOMER: "/reservations", MANAGER: "/manager", ADMIN: "/admin" }[role];
}

export async function logout() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: sha256(token) } });
  jar.set(SESSION_COOKIE, "", { secure: !isDemo(), httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  return { ok: true };
}

