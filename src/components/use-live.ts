"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/client-api";

export function useLive<T>(initial: T, path: string | null) {
  const [data, setData] = useState<T | null>(initial);
  const [interrupted, setInterrupted] = useState(false);

  const refresh = useCallback(async () => {
    if (!path || document.visibilityState === "hidden") return;
    try {
      const latest = await api<T>(path);
      setData(latest); setInterrupted(false);
    } catch (error) {
      if (error instanceof ApiError && ["FORBIDDEN", "SIGN_IN", "NOT_FOUND"].includes(error.code)) setData(null);
      setInterrupted(true);
    }
  }, [path]);

  useEffect(() => {
    if (!path) return;
    const timer = window.setInterval(() => void refresh(), 5_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [path, refresh]);

  return { data, refresh, interrupted };
}
