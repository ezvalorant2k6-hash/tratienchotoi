"use client";

import { useState } from "react";
import { LogIn, LogOut, UserRound } from "lucide-react";
import { toast } from "sonner";
import { signInWithGoogle, signOut } from "@/lib/supabase-browser";
import { useAuthSession } from "@/lib/use-auth-session";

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
        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-sky-400/50 hover:bg-[#131D33] disabled:opacity-60 cursor-pointer"
      >
        <LogIn className="h-3.5 w-3.5 text-sky-400" />
        <span>Đăng nhập Google</span>
      </button>
    );
  }

  return (
    <div className="inline-flex items-center gap-1.5">
      <span className="hidden max-w-[160px] items-center gap-1.5 truncate rounded-xl border border-sky-400/25 bg-sky-500/10 px-2.5 py-1.5 text-[11px] font-medium text-sky-200 sm:inline-flex">
        <UserRound className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{email}</span>
      </span>
      <button
        type="button"
        onClick={() => void signOut()}
        title="Đăng xuất"
        aria-label="Đăng xuất"
        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0F172A] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-500 hover:text-white cursor-pointer"
      >
        <LogOut className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Đăng xuất</span>
      </button>
    </div>
  );
}
