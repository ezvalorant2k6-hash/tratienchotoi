"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { AuthButton } from "@/components/AuthButton";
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
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#060B16] px-4 text-center">
      <div className="max-w-sm space-y-3 rounded-2xl border border-slate-700/60 bg-[#0F172A] p-6 shadow-lg shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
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
          <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {denied}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {enabled && !loading && <AuthButton />}
          <Link
            href={`/f/${slug}`}
            className="inline-flex min-h-[36px] items-center rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 px-4 py-2 text-xs font-medium text-white"
          >
            Mở trang công khai
          </Link>
        </div>
      </div>
    </div>
  );
}
