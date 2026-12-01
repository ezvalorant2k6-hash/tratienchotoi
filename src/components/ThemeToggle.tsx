"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";

export function ThemeToggle() {
  const { theme, mounted, toggleTheme } = useTheme();
  const isLight = mounted && theme === "light";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={isLight ? "Chuyển sang giao diện tối" : "Chuyển sang giao diện sáng"}
      aria-label={
        isLight ? "Chuyển sang giao diện tối" : "Chuyển sang giao diện sáng"
      }
      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0F172A] px-2.5 py-2 text-xs font-medium text-slate-200 transition-colors duration-200 hover:border-sky-400/50 hover:bg-[#131D33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 cursor-pointer"
    >
      {isLight ? (
        <Moon className="h-3.5 w-3.5 text-sky-400" />
      ) : (
        <Sun className="h-3.5 w-3.5 text-amber-300" />
      )}
      <span className="hidden md:inline">
        {isLight ? "Tối" : "Sáng"}
      </span>
    </button>
  );
}
