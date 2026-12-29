export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production" &&
      process.env.NEXT_PHASE !== "phase-production-build" &&
      process.env.KAKAO_SELF_DISPATCH_MODE === "request") {
    const { requestKakaoSelfDispatch } = await import("./services/kakao-self-request-dispatch");
    void requestKakaoSelfDispatch();
  }
}
