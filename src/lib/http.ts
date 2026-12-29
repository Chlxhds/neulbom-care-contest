import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import type { ZodType } from "zod";
import { AppError, forbidden } from "./errors";

const privateHeaders = { "Cache-Control": "private, no-store", "Vary": "Cookie" };

export function result(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: privateHeaders });
}

export function apiRoute<Args extends unknown[]>(fn: (req: Request, ...args: Args) => Promise<unknown>) {
  return async (req: Request, ...args: Args) => {
    try {
      if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
        if (!process.env.APP_ORIGIN || req.headers.get("origin") !== process.env.APP_ORIGIN) throw forbidden();
      }
      const response = await fn(req, ...args);
      return response instanceof Response ? response : result(response);
    } catch (error) {
      if (error instanceof AppError) {
        return result({ code: error.code, message: error.message, ...error.details }, error.status);
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2002"].includes(error.code)) {
        return result({ code: "CONFLICT", message: "동시에 변경된 내용이 있습니다. 새로고침 후 다시 시도해 주세요." }, 409);
      }
      console.error("요청 처리 실패", error instanceof Prisma.PrismaClientKnownRequestError ? error.code : "UNEXPECTED");
      return result({ code: "INTERNAL", message: "잠시 후 다시 시도해 주세요." }, 500);
    }
  };
}

export function parse<T>(value: unknown, schema: ZodType<T>): T {
  const checked = schema.safeParse(value);
  if (!checked.success) {
    const fields = Object.fromEntries(checked.error.issues.map(issue => [issue.path.join("."), issue.message]));
    throw new AppError(400, "VALIDATION", "입력 내용을 확인해 주세요.", { fields });
  }
  return checked.data;
}

export async function json<T>(req: Request, schema: ZodType<T>, maxBytes = 16_384): Promise<T> {
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json") || !req.body) {
    throw new AppError(400, "JSON_REQUIRED", "입력 내용을 확인해 주세요.");
  }
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBytes) {
        await reader.cancel();
        throw new AppError(413, "PAYLOAD_SIZE", "입력 가능한 크기를 초과했습니다.");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  let value: unknown;
  try { value = JSON.parse(text); } catch {
    throw new AppError(400, "INVALID_JSON", "입력 내용을 확인해 주세요.");
  }
  return parse(value, schema);
}

export type IdContext = { params: Promise<{ id: string }> };
