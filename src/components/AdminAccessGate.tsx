"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, Lock } from "lucide-react";
import { AuthButton } from "@/components/AuthButton";
import { ThemeToggle } from "@/components/ThemeToggle";
import { authFetch } from "@/lib/supabase-browser";
import { useAuthSession } from "@/lib/use-auth-session";

/**
 * Hiện khi mở trang quản trị mà thiếu/sai mã bí mật.
 * Nếu bạn đăng nhập bằng Gmail đã được cấp quyền thì tự vào được, không cần link.
 */
export function AdminAccessGate({
  slug,
  reason,
}: {
  slug: string;
  reason: "missing" | "invalid";
}) {
  const router = useRouter();
  const { enabled, loading, email, session } = useAuthSession();
  const [checking, setChecking] = useState(false);
  const [denied, setDenied] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    let active = true;
    setChecking(true);
    setDenied(null);
    authFetch(`/api/funds/${slug}/access`, { method: "POST" })
      .then(async (res) => {
        const data = await res.json();
        if (!active) return;
        if (res.ok && data.adminToken) {
          router.replace(`/f/${slug}/admin?token=${data.adminToken}`);
        } else {
          setDenied(data.error || "Tài khoản chưa được cấp quyền.");
          setChecking(false);
        }
      })
      .catch(() => {
        if (active) {
          setDenied("Không thể kiểm tra quyền truy cập.");
          setChecking(false);
        }
      });
    return () => {
      active = false;
    };
  }, [session, slug, router]);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#060B16] bg-dot-pattern px-4 text-center">
      <div className="w-full max-w-sm space-y-3.5 rounded-2xl border border-slate-700/60 bg-[#0F172A]/95 p-6 shadow-xl shadow-black/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-sky-400/30 bg-sky-500/10 text-sky-400">
          <Lock className="h-5 w-5" />
        </div>
        <h1 className="text-base font-semibold text-slate-100">
          {reason === "missing"
            ? "Cần link quản trị hoặc đăng nhập"
            : "Link quản trị không hợp lệ"}
        </h1>
        <p className="text-xs leading-relaxed text-slate-400">
          Mở đúng link quản trị bí mật đã cấp khi tạo đợt thu
          {enabled ? ", hoặc đăng nhập Gmail đã được chủ sở hữu mời." : "."}
        </p>

        {checking && (
          <p className="inline-flex items-center gap-1.5 text-xs text-sky-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Đang kiểm tra quyền của {email}...
          </p>
        )}
        {denied && (
          <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {denied}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <ThemeToggle />
          {enabled && !loading && <AuthButton />}
          <Link
            href={`/f/${slug}`}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 px-4 py-2 text-xs font-medium text-white transition-colors duration-200 hover:from-blue-500 hover:to-sky-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          >
            <span>Mở trang công khai</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
