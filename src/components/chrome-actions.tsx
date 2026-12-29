"use client";

import { Moon, Sun } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { api, errorText } from "@/lib/client-api";

const themeEvent = "neulbom-theme";
function subscribe(cb: () => void) {
  window.addEventListener(themeEvent, cb);
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", cb);
  return () => { window.removeEventListener(themeEvent, cb); media.removeEventListener("change", cb); };
}
function darkTheme() {
  return (document.documentElement.dataset.theme ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";
}

export function ThemeButton() {
  const dark = useSyncExternalStore(subscribe, darkTheme, () => false);
  return <button type="button" className="icon-button" aria-label={dark ? "밝은 화면으로 변경" : "어두운 화면으로 변경"} onClick={() => {
    const theme = dark ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("neulbom-theme", theme); } catch { /* 화면에는 이미 적용됩니다. */ }
    window.dispatchEvent(new Event(themeEvent));
  }}>{dark ? <Sun size={20} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}</button>;
}

export function LogoutButton() {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  return <div className="logout">
    <button type="button" className="button button-plain" disabled={pending} onClick={async () => {
      setPending(true);
      try { await api("/api/auth/logout", "POST"); window.location.assign("/"); }
      catch (failure) { setError(errorText(failure)); setPending(false); }
    }}>{pending ? "로그아웃 중" : "로그아웃"}</button>
    {error && <p role="alert" className="toast">{error}</p>}
  </div>;
}
