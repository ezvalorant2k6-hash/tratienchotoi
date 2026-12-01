"use client";

import { useState } from "react";
import { Loader2, LogOut, UserRound } from "lucide-react";
import { toast } from "sonner";
import { signInWithGoogle, signOut } from "@/lib/supabase-browser";
import { useAuthSession } from "@/lib/use-auth-session";

function GoogleGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

/** Nút đăng nhập Google tùy chọn — không đăng nhập vẫn dùng đầy đủ bằng link bí mật. */
export function AuthButton() {
  const { enabled, loading, email } = useAuthSession();
  const [busy, setBusy] = useState(false);

  if (!enabled || loading) return null;

  if (!email) {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const err = await signInWithGoogle();
          if (err) {
            toast.error(err);
            setBusy(false);
          }
        }}
        className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-700/80 bg-[#0F172A] px-3 py-2 text-xs font-medium text-slate-100 transition-colors duration-200 hover:border-sky-400/50 hover:bg-[#131D33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 disabled:opacity-60 cursor-pointer"
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
        ) : (
          <GoogleGlyph />
        )}
        <span>Đăng nhập Google</span>
      </button>
    );
  }

  return (
    <div className="inline-flex items-center gap-1.5">
      <span
        title={email}
        className="inline-flex min-h-[40px] max-w-[116px] items-center gap-1.5 truncate rounded-xl border border-sky-400/25 bg-sky-500/10 px-2.5 py-2 text-[11px] font-medium text-sky-200 sm:max-w-[170px]"
      >
        <UserRound className="h-3.5 w-3.5 shrink-0 text-sky-400" />
        <span className="truncate">{email}</span>
      </span>
      <button
        type="button"
        onClick={() => void signOut()}
        title="Đăng xuất"
        aria-label="Đăng xuất"
        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0F172A] px-2.5 py-2 text-xs font-medium text-slate-300 transition-colors duration-200 hover:border-slate-500 hover:bg-[#131D33] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 cursor-pointer"
      >
        <LogOut className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Đăng xuất</span>
      </button>
    </div>
  );
}
