import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { AppError } from "./errors";

type EncryptionKey = "MEMO_KEY" | "KAKAO_SELF_STORAGE_KEY";

export function key(name: EncryptionKey | "AUTH_KEY") {
  const value = process.env[name];
  if (!value || !/^[a-f0-9]{64}$/i.test(value)) {
    throw new AppError(503, "CONFIGURATION", "서비스 보안 설정을 확인하고 있습니다.");
  }
  return Buffer.from(value, "hex");
}

export function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function mac(value: string) {
  return createHmac("sha256", key("AUTH_KEY")).update(value).digest("hex");
}

export function equal(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function seal(value: string, context: string, encryptionKey: EncryptionKey = "MEMO_KEY") {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(encryptionKey), iv);
  cipher.setAAD(Buffer.from(context));
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map(part => part.toString("base64url")).join(".");
}

export function unseal(value: string | null, context: string, encryptionKey: EncryptionKey = "MEMO_KEY"): string | null {
  if (!value) return null;
  const [iv, tag, ciphertext] = value.split(".").map(part => Buffer.from(part, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", key(encryptionKey), iv);
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

export function isDemo() {
  if (process.env.APP_MODE !== "demo") return false;
  try {
    const origin = new URL(process.env.APP_ORIGIN ?? "");
    return ["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname);
  } catch {
    return false;
  }
}

export function isPublicTest() {
  return process.env.APP_MODE === "public-test";
}
