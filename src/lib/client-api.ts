import type { ZodType } from "zod";

export class ApiError extends Error {
  readonly code: string;
  readonly fields: Record<string, string>;
  readonly warnings: string[];
  constructor(message: string, payload?: { code?: string; fields?: Record<string, string>; warnings?: string[] }) {
    super(message);
    this.code = payload?.code ?? "REQUEST_FAILED";
    this.fields = payload?.fields ?? {};
    this.warnings = payload?.warnings ?? [];
  }
}

export async function api<T>(path: string, method = "GET", data?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method, cache: "no-store", ...(data === undefined ? {} : {
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
      }),
    });
  } catch {
    throw new ApiError("인터넷 연결을 확인한 후 다시 시도해 주세요.");
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload === null) {
    throw new ApiError(payload?.message ?? "다시 시도해 주세요.", payload);
  }
  return payload as T;
}

export function checked<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new ApiError(result.error.issues[0]?.message ?? "입력 내용을 확인해 주세요.");
  return result.data;
}

export function errorText(error: unknown) {
  return error instanceof ApiError ? error.message : "잠시 후 다시 시도해 주세요.";
}
