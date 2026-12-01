"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, Cloud, Lock } from "lucide-react";
import { authFetch } from "@/lib/supabase-browser";
import { useAuthSession } from "@/lib/use-auth-session";
import { formatDateTimeVN } from "@/lib/vietnamese";

interface MyFund {
  slug: string;
  title: string;
  mode: "fixed" | "capital";
  created_at: string;
  role: "owner" | "admin";
  adminToken: string;
}

/** Chỉ hiện khi đã đăng nhập: các đợt thu gắn với tài khoản, mở được trên mọi thiết bị. */
export function MyFundsPanel() {
  const { enabled, email, session } = useAuthSession();
  const [funds, setFunds] = useState<MyFund[] | null>(null);

  useEffect(() => {
    if (!session) {
      setFunds(null);
      return;
    }
    let active = true;
    authFetch("/api/me/funds", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && Array.isArray(data.funds)) setFunds(data.funds);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [session]);

  if (!enabled || !email || !funds || funds.length === 0) return null;

  return (
    <section
      aria-label="Đợt thu gắn với tài khoản"
      className="mb-4 rounded-2xl border border-sky-400/20 bg-[#0F172A]/95 p-4 shadow-lg shadow-black/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
    >
      <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-300">
        <Cloud className="h-3.5 w-3.5" />
        <span>Đợt thu của tôi ({funds.length})</span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {funds.slice(0, 8).map((f) => (
          <Link
            key={f.slug}
            href={`/f/${f.slug}/admin?token=${f.adminToken}`}
            className="group flex min-h-[52px] items-center justify-between gap-2.5 rounded-xl border border-slate-800 bg-[#091020] px-3.5 py-2.5 transition-colors duration-200 hover:border-sky-400/50 hover:bg-[#131D33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 cursor-pointer"
          >
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-slate-100">
                {f.title}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                {f.mode === "capital" ? "Thu hồi vốn" : "Thu quỹ cố định"} ·{" "}
                {formatDateTimeVN(f.created_at)}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                  f.role === "owner"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    : "border-sky-500/30 bg-sky-500/10 text-sky-300"
                }`}
              >
                <Lock className="h-2.5 w-2.5" />
                {f.role === "owner" ? "Chủ" : "Quản trị"}
              </span>
              <ChevronRight className="h-3.5 w-3.5 text-slate-500 transition-colors duration-200 group-hover:text-sky-400" />
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
