"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

type Theme = "dark" | "light";
const eventName = "cresco-theme-change";

function subscribe(callback: () => void) {
  function syncStorage(event: StorageEvent) {
    if (event.key !== "cresco-theme") return;
    document.documentElement.dataset.theme = event.newValue === "light" ? "light" : "dark";
    callback();
  }
  window.addEventListener(eventName, callback);
  window.addEventListener("storage", syncStorage);
  return () => {
    window.removeEventListener(eventName, callback);
    window.removeEventListener("storage", syncStorage);
  };
}

function snapshot(): Theme {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem("cresco-theme", theme); } catch { /* Storage may be unavailable. */ }
  window.dispatchEvent(new Event(eventName));
}

export function ThemeToggle({ floating = false }: { floating?: boolean }) {
  const theme = useSyncExternalStore(subscribe, snapshot, () => "dark" as Theme);
  return <button type="button" className={`theme-toggle ${floating ? "theme-toggle-floating" : ""}`}
    aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
    title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
    onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
    {theme === "dark" ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
    <span>{theme === "dark" ? "Light" : "Dark"} mode</span>
  </button>;
}

export function PublicThemeToggle() {
  const pathname = usePathname();
  return pathname === "/" || pathname.startsWith("/auth/") || pathname === "/onboarding"
    ? <ThemeToggle floating /> : null;
}
