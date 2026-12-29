export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export function forbidden() {
  return new AppError(403, "FORBIDDEN", "이 예약이나 기능에 접근할 권한이 없습니다.");
}

export function notFound() {
  return new AppError(404, "NOT_FOUND", "요청하신 정보를 찾을 수 없습니다.");
}
