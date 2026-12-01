"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Link2,
  Loader2,
  LogIn,
  ShieldCheck,
  Trash2,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ModalDialog";
import { authFetch, signInWithGoogle } from "@/lib/supabase-browser";
import { useAuthSession } from "@/lib/use-auth-session";
import type { FundAdmin } from "@/types/fund";

interface AdminAccessModalProps {
  open: boolean;
  onClose: () => void;
  slug: string;
  adminToken: string;
  /** Gọi khi mã link quản trị bị đổi (sau khi gỡ quản trị viên) */
  onTokenRotated: (newToken: string) => void;
}

export function AdminAccessModal({
  open,
  onClose,
  slug,
  adminToken,
  onTokenRotated,
}: AdminAccessModalProps) {
  const { enabled, loading: authLoading, email, session } = useAuthSession();
  const [admins, setAdmins] = useState<FundAdmin[]>([]);
  const [myRole, setMyRole] = useState<"owner" | "admin" | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  const base = `/api/funds/${slug}`;
  const tokenQs = `token=${encodeURIComponent(adminToken)}`;

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch(`${base}/admins?${tokenQs}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok) {
        setAdmins(data.admins ?? []);
        setMyRole(data.myRole ?? null);
      }
    } finally {
      setLoading(false);
    }
  }, [base, tokenQs]);

  useEffect(() => {
    if (open) void reload();
    // reload lại khi đăng nhập/đăng xuất
  }, [open, reload, session]);

  const handleClaim = async () => {
    setBusy(true);
    try {
      const res = await authFetch(`${base}/claim?${tokenQs}`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể liên kết.");
      toast.success("Đã liên kết đợt thu với tài khoản của bạn");
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi liên kết tài khoản.");
    } finally {
      setBusy(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setBusy(true);
    try {
      const res = await authFetch(`${base}/admins?${tokenQs}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: inviteEmail.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể mời.");
      setAdmins(data.admins ?? []);
      setInviteEmail("");
      toast.success("Đã thêm đồng quản trị. Họ đăng nhập Gmail này để truy cập.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi khi mời quản trị viên.");
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (targetEmail: string) => {
    setBusy(true);
    try {
      const res = await authFetch(
        `${base}/admins?${tokenQs}&email=${encodeURIComponent(targetEmail)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể gỡ.");
      setConfirmRemove(null);
      toast.success(`Đã gỡ ${targetEmail}. Đang làm mới link quản trị...`);
      if (data.newAdminToken) {
        onTokenRotated(data.newAdminToken as string);
      } else {
        setAdmins(data.admins ?? []);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi khi gỡ quản trị viên.");
    } finally {
      setBusy(false);
    }
  };

  const linked = Boolean(myRole);

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title="Tài khoản & Quản trị viên"
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4 text-xs">
        <p className="leading-relaxed text-slate-400">
          Đăng nhập là <span className="text-slate-200">tùy chọn</span>. Link quản
          trị bí mật vẫn dùng bình thường. Đăng nhập Google giúp mở đợt thu trên
          mọi thiết bị, mời đồng quản trị và ghi rõ <em>ai</em> đã sửa gì trong Nhật ký.
        </p>

        {!enabled && !authLoading && (
          <div className="rounded-xl border border-slate-800 bg-[#091020] px-3.5 py-3 text-slate-400">
            Tính năng đăng nhập chưa được bật trên hệ thống này.
          </div>
        )}

        {enabled && !email && (
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={async () => {
              const err = await signInWithGoogle();
              if (err) toast.error(err);
            }}
          >
            <LogIn className="h-4 w-4 text-sky-400" />
            <span>Đăng nhập bằng Google</span>
          </Button>
        )}

        {enabled && email && !linked && (
          <div className="space-y-2 rounded-xl border border-sky-400/25 bg-sky-500/10 p-3.5">
            <p className="text-slate-200">
              Đang đăng nhập: <span className="font-semibold">{email}</span>
            </p>
            <Button
              type="button"
              disabled={busy}
              onClick={() => void handleClaim()}
              className="w-full"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Link2 className="h-4 w-4" />
              )}
              <span>Liên kết đợt thu này với tài khoản của tôi</span>
            </Button>
          </div>
        )}

        {linked && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-emerald-200">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>
              {email} · {myRole === "owner" ? "Chủ sở hữu" : "Quản trị viên"}
            </span>
          </div>
        )}

        {/* Danh sách quản trị viên */}
        <div className="space-y-2">
          <div className="flex items-center justify-between font-medium text-slate-300">
            <span>Quản trị viên đã liên kết ({admins.length})</span>
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          </div>

          {admins.length === 0 && !loading ? (
            <p className="rounded-xl border border-slate-800 bg-[#091020] px-3.5 py-3 text-slate-500">
              Chưa có tài khoản nào liên kết. Đợt thu vẫn dùng link bí mật.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {admins.map((a) => (
                <li
                  key={a.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#091020] px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-100">
                      {a.email}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {a.role === "owner" ? "Chủ sở hữu" : "Quản trị viên"}
                    </div>
                  </div>

                  {myRole === "owner" && a.role !== "owner" && (
                    confirmRemove === a.email ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRemove(a.email)}
                          className="min-h-[38px] rounded-lg bg-rose-600 px-3 text-[11px] font-medium text-white transition-colors duration-200 hover:bg-rose-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70 cursor-pointer"
                        >
                          Gỡ &amp; đổi link
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRemove(null)}
                          className="min-h-[38px] rounded-lg border border-slate-700 px-3 text-[11px] text-slate-300 transition-colors duration-200 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 cursor-pointer"
                        >
                          Hủy
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRemove(a.email)}
                        aria-label={`Gỡ ${a.email}`}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-800 text-slate-400 transition-colors duration-200 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )
                  )}
                </li>
              ))}
            </ul>
          )}

          {confirmRemove && (
            <p className="text-[11px] text-amber-300">
              Gỡ quyền sẽ đổi mã link quản trị. Các link quản trị cũ (kể cả của bạn
              ở thiết bị khác) sẽ hết hiệu lực — hãy đăng nhập để mở lại.
            </p>
          )}
        </div>

        {/* Mời đồng quản trị (chỉ chủ sở hữu) */}
        {myRole === "owner" && (
          <form onSubmit={handleInvite} className="space-y-2">
            <label className="block font-medium text-slate-300">
              Mời đồng quản trị bằng Gmail
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="ten@gmail.com"
                className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-slate-700 bg-[#091020] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 transition-colors duration-200 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
              />
              <Button
                type="submit"
                disabled={busy || !inviteEmail.trim()}
                className="min-h-[42px] shrink-0"
              >
                <UserPlus className="h-4 w-4" />
                <span>Mời</span>
              </Button>
            </div>
          </form>
        )}

        {linked && myRole !== "owner" && (
          <p className="text-[11px] text-slate-500">
            Chỉ chủ sở hữu mới mời hoặc gỡ được quản trị viên.
          </p>
        )}
      </div>
    </ModalDialog>
  );
}
