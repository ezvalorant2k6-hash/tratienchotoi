"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { Toaster } from "sonner";

export type AppTheme = "dark" | "light";

export const THEME_STORAGE_KEY = "tratien_theme";

interface ThemeContextValue {
  theme: AppTheme;
  mounted: boolean;
  setTheme: (next: AppTheme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  mounted: false,
  setTheme: () => undefined,
  toggleTheme: () => undefined,
});

function applyThemeToDom(next: AppTheme) {
  const root = document.documentElement;
  root.classList.remove("dark", "light");
  root.classList.add(next);
  root.style.colorScheme = next;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>("dark");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    let initial: AppTheme = "dark";
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "light") initial = "light";
    } catch {
      if (document.documentElement.classList.contains("light")) {
        initial = "light";
      }
    }
    applyThemeToDom(initial);
    setThemeState(initial);
    setMounted(true);
  }, []);

  const setTheme = useCallback((next: AppTheme) => {
    setThemeState(next);
    applyThemeToDom(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Bỏ qua lỗi storage ở chế độ ẩn danh
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  return (
    <ThemeContext.Provider value={{ theme, mounted, setTheme, toggleTheme }}>
      {children}
      <Toaster
        theme={theme}
        position="bottom-right"
        duration={5000}
        richColors
        closeButton
        toastOptions={{
          style:
            theme === "light"
              ? {
                  background: "#FFFFFF",
                  border: "1px solid #CBD5E1",
                  color: "#0F172A",
                }
              : {
                  background: "#0F172A",
                  border: "1px solid #334155",
                  color: "#F8FAFC",
                },
        }}
      />
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
