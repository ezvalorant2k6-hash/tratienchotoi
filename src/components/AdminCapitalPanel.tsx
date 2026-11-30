"use client";

import { useMemo, useState } from "react";
import {
  History,
  Loader2,
  Minus,
  Plus,
  Search,
  Trash2,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { formatDateTimeVN, formatVND, normalizeName } from "@/lib/vietnamese";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ModalDialog";
import { MultiPhotoRosterInput } from "@/components/MultiPhotoRosterInput";
import type { CapitalDebtLog, CapitalMemberSummary } from "@/types/fund";

interface AdminCapitalPanelProps {
  slug: string;
  adminToken: string;
  members: CapitalMemberSummary[];
  debtLogs: CapitalDebtLog[];
  onUpdated: (
    members: CapitalMemberSummary[],
    debtLogs: CapitalDebtLog[]
  ) => void;
  onRefreshAll: () => Promise<void>;
}

const QUICK_AMOUNT_CHIPS = [50_000, 100_000, 200_000, 500_000, 1_000_000];

export function AdminCapitalPanel({
  slug,
  adminToken,
  members,
  debtLogs,
  onUpdated,
  onRefreshAll,
}: AdminCapitalPanelProps) {
  const [search, setSearch] = useState("");
  const [onlyIndebted, setOnlyIndebted] = useState(false);
  const [showLogs, setShowLogs] = useState(false);

  // Modal cộng/trừ tiền cho 1 CTV
  const [adjustTarget, setAdjustTarget] =
    useState<CapitalMemberSummary | null>(null);
  const [adjustSign, setAdjustSign] = useState<1 | -1>(1);
  const [adjustAmountInput, setAdjustAmountInput] = useState("");
  const [adjustNote, setAdjustNote] = useState("");
  const [savingAdjust, setSavingAdjust] = useState(false);

  // Modal thêm CTV mới
  const [addOpen, setAddOpen] = useState(false);
  const [newNamesRaw, setNewNamesRaw] = useState("");
  const [savingAdd, setSavingAdd] = useState(false);

  // Xác nhận xóa CTV
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const memberNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of members) {
      map.set(m.id, m.name);
    }
    return map;
  }, [members]);

  const filteredMembers = useMemo(() => {
    const q = normalizeName(search);
    return members.filter((m) => {
      if (onlyIndebted && m.remaining_debt <= 0) return false;
      if (q && !normalizeName(m.name).includes(q)) return false;
      return true;
    });
  }, [members, search, onlyIndebted]);

  const openAdjustModal = (member: CapitalMemberSummary) => {
    setAdjustTarget(member);
    setAdjustSign(1);
    setAdjustAmountInput("");
    setAdjustNote("");
  };

  const handleConfirmAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget || savingAdjust) return;

    const numeric = Math.round(
      Number(adjustAmountInput.replace(/[^\d]/g, "")) || 0
    );
    if (numeric <= 0) {
      toast.error("Vui lòng nhập số tiền hợp lệ lớn hơn 0.");
      return;
    }

    setSavingAdjust(true);
    try {
      const res = await fetch(
        `/api/funds/${slug}/members/${adjustTarget.id}/debt?token=${encodeURIComponent(
          adminToken
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            deltaAmount: adjustSign * numeric,
            note: adjustNote.trim() || undefined,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể cập nhật số nợ.");
      }

      onUpdated(data.capitalMembers, data.debtLogs);
      toast.success(
        `${adjustSign > 0 ? "Đã cộng" : "Đã giảm"} ${formatVND(numeric)} cho ${
          adjustTarget.name
        }`
      );
      setAdjustTarget(null);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Lỗi khi cập nhật số nợ."
      );
    } finally {
      setSavingAdjust(false);
    }
  };

  const handleAddMembers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingAdd) return;
    if (!newNamesRaw.trim()) {
      toast.error("Vui lòng nhập tên CTV cần thêm.");
      return;
    }

    setSavingAdd(true);
    try {
      const res = await fetch(
        `/api/funds/${slug}/members?token=${encodeURIComponent(adminToken)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rawNames: newNamesRaw }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể thêm CTV.");
      }

      onUpdated(data.capitalMembers, data.debtLogs);
      if (data.addedCount > 0) {
        toast.success(`Đã thêm ${data.addedCount} CTV mới.`);
      } else {
        toast.info("Các tên này đã có trong danh sách.");
      }
      setNewNamesRaw("");
      setAddOpen(false);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Lỗi kết nối khi thêm CTV."
      );
    } finally {
      setSavingAdd(false);
    }
  };

  const handleDeleteMember = async (memberId: string, name: string) => {
    if (deletingId) return;
    setDeletingId(memberId);
    try {
      const res = await fetch(
        `/api/funds/${slug}/members/${memberId}?token=${encodeURIComponent(
          adminToken
        )}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Không thể xóa CTV.");
      }
      setConfirmDeleteId(null);
      await onRefreshAll();
      toast.success(`Đã xóa CTV ${name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi khi xóa CTV.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-[#1E2D4A] bg-[#0F172A]/95 shadow-lg shadow-black/25">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2D4A] px-4 py-3.5">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-100">
            Công nợ Cộng tác viên ({members.length})
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowLogs((prev) => !prev)}
          >
            <History className="h-3.5 w-3.5" />
            <span>{showLogs ? "Ẩn lịch sử" : `Lịch sử (${debtLogs.length})`}</span>
          </Button>
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() => setAddOpen(true)}
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Thêm CTV mới</span>
          </Button>
        </div>
      </div>

      {/* Bộ lọc nhanh */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#1E2D4A] bg-[#0B1221]/60 px-4 py-2.5">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm tên CTV..."
            className="w-full rounded-lg border border-[#1E2D4A] bg-[#070D19] py-1.5 pr-3 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => setOnlyIndebted((prev) => !prev)}
          className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
            onlyIndebted
              ? "border-sky-400/50 bg-sky-500/15 text-sky-300"
              : "border-[#1E2D4A] bg-[#070D19] text-slate-300 hover:border-slate-600"
          }`}
        >
          {onlyIndebted ? "Đang lọc: Còn nợ" : "Lọc: Còn nợ"}
        </button>
      </div>

      {filteredMembers.length === 0 ? (
        <div className="px-4 py-8 text-center text-sm text-slate-400">
          {members.length === 0
            ? "Chưa có CTV nào. Bấm 'Thêm CTV mới' để bắt đầu."
            : "Không có CTV nào khớp bộ lọc."}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#1E2D4A] bg-[#0B1221] text-[11px] font-medium uppercase tracking-wider text-slate-400">
                <th scope="col" className="w-10 px-4 py-2.5 tabular-nums">
                  #
                </th>
                <th scope="col" className="px-4 py-2.5">
                  Cộng tác viên
                </th>
                <th scope="col" className="px-4 py-2.5 text-right">
                  Tổng vốn
                </th>
                <th scope="col" className="px-4 py-2.5 text-right">
                  Đã trả
                </th>
                <th scope="col" className="px-4 py-2.5 text-right">
                  Còn nợ
                </th>
                <th scope="col" className="px-4 py-2.5 text-right">
                  Thao tác
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2D4A]/70">
              {filteredMembers.map((member, idx) => {
                const isConfirmingDel = confirmDeleteId === member.id;
                const isDeleting = deletingId === member.id;

                return (
                  <tr key={member.id} className="hover:bg-[#16223A]/50">
                    <td className="px-4 py-3 text-xs text-slate-400 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-100">
                      {member.name}
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-slate-300 tabular-nums whitespace-nowrap">
                      {formatVND(member.total_debt)}
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-emerald-300 tabular-nums whitespace-nowrap">
                      {formatVND(member.paid_amount)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                      {member.remaining_debt > 0 ? (
                        <span className="inline-flex items-center rounded-md border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-300">
                          {formatVND(member.remaining_debt)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                          {member.total_debt === 0 ? "0đ" : "Đã xong"}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openAdjustModal(member)}
                          className="border-sky-400/35 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 hover:text-sky-200"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Cộng tiền</span>
                        </Button>

                        {isConfirmingDel ? (
                          <>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() =>
                                handleDeleteMember(member.id, member.name)
                              }
                              className="rounded-lg bg-rose-600 px-2 py-1 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-60 cursor-pointer"
                            >
                              {isDeleting ? "..." : "Xóa"}
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg border border-[#1E2D4A] px-2 py-1 text-xs text-slate-300 hover:bg-[#16223A] cursor-pointer"
                            >
                              Hủy
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(member.id)}
                            title="Xóa CTV"
                            aria-label={`Xóa CTV ${member.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#1E2D4A] bg-[#0B1221] text-slate-400 hover:border-rose-500/40 hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {showLogs && (
        <div className="border-t border-[#1E2D4A] bg-[#0B1221]/80 px-4 py-3 space-y-2">
          <div className="text-xs font-semibold text-slate-300">
            Lịch sử cộng / trừ công nợ gần đây
          </div>
          {debtLogs.length === 0 ? (
            <p className="text-xs text-slate-500">Chưa có giao dịch điều chỉnh nào.</p>
          ) : (
            <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1 text-xs">
              {debtLogs.map((log) => (
                <li
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#1E2D4A] bg-[#070D19] px-3 py-2"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-slate-100">
                      {memberNameById.get(log.member_id) ?? "CTV"}
                    </span>
                    {log.note && (
                      <span className="ml-2 text-slate-400">· {log.note}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 tabular-nums">
                    <span
                      className={`font-semibold ${
                        log.delta_amount > 0
                          ? "text-amber-300"
                          : "text-emerald-300"
                      }`}
                    >
                      {log.delta_amount > 0 ? "+" : ""}
                      {formatVND(log.delta_amount)}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {formatDateTimeVN(log.created_at)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Modal cộng / trừ tiền nhanh */}
      <ModalDialog
        open={Boolean(adjustTarget)}
        onClose={() => {
          if (!savingAdjust) setAdjustTarget(null);
        }}
        title={
          adjustTarget ? `Cập nhật nợ: ${adjustTarget.name}` : "Cập nhật nợ"
        }
        maxWidthClass="max-w-md"
      >
        {adjustTarget && (
          <form onSubmit={handleConfirmAdjust} className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-[#1E2D4A] bg-[#0B1221] px-3.5 py-2.5 text-xs tabular-nums">
              <span className="text-slate-400">Dư nợ hiện tại</span>
              <span className="font-semibold text-amber-300">
                {formatVND(adjustTarget.remaining_debt)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAdjustSign(1)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold transition cursor-pointer ${
                  adjustSign === 1
                    ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                    : "border-[#1E2D4A] bg-[#0B1221] text-slate-400 hover:text-slate-200"
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Cộng nợ mới</span>
              </button>
              <button
                type="button"
                onClick={() => setAdjustSign(-1)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold transition cursor-pointer ${
                  adjustSign === -1
                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                    : "border-[#1E2D4A] bg-[#0B1221] text-slate-400 hover:text-slate-200"
                }`}
              >
                <Minus className="h-3.5 w-3.5" />
                <span>Giảm / Điều chỉnh</span>
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Số tiền (VND)
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoFocus
                value={adjustAmountInput}
                onChange={(e) =>
                  setAdjustAmountInput(e.target.value.replace(/[^\d]/g, ""))
                }
                placeholder="VD: 250000"
                className="mt-1.5 block w-full rounded-xl border border-[#1E2D4A] bg-[#0B1221] px-3.5 py-2.5 text-base font-semibold text-slate-100 tabular-nums placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {QUICK_AMOUNT_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setAdjustAmountInput(String(chip))}
                    className="rounded-lg border border-[#1E2D4A] bg-[#0B1221] px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-sky-400/40 hover:text-sky-300 tabular-nums cursor-pointer"
                  >
                    +{chip / 1000}k
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Ghi chú (tùy chọn)
              </label>
              <input
                type="text"
                maxLength={120}
                value={adjustNote}
                onChange={(e) => setAdjustNote(e.target.value)}
                placeholder="VD: Lô hàng 30/11"
                className="mt-1.5 block w-full rounded-xl border border-[#1E2D4A] bg-[#0B1221] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={savingAdjust}
                onClick={() => setAdjustTarget(null)}
              >
                Hủy
              </Button>
              <Button type="submit" size="sm" disabled={savingAdjust}>
                {savingAdjust ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Đang lưu...</span>
                  </>
                ) : (
                  <span>Xác nhận</span>
                )}
              </Button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Modal thêm CTV mới */}
      <ModalDialog
        open={addOpen}
        onClose={() => {
          if (!savingAdd) setAddOpen(false);
        }}
        title="Thêm Cộng tác viên mới"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleAddMembers} className="space-y-4">
          <MultiPhotoRosterInput
            maxImages={5}
            buttonLabel="Quét ảnh danh sách (AI)"
            onMembersExtracted={(names) => {
              const existing = newNamesRaw
                .split(/\r?\n/)
                .map((s) => s.trim())
                .filter(Boolean);
              const merged = Array.from(new Set([...existing, ...names]));
              setNewNamesRaw(merged.join("\n"));
            }}
          />

          <div>
            <label className="block text-xs font-medium text-slate-300">
              Tên CTV (mỗi người 1 dòng)
            </label>
            <textarea
              rows={5}
              value={newNamesRaw}
              onChange={(e) => setNewNamesRaw(e.target.value)}
              placeholder={"Nguyễn Văn An\nTrần Thị Bình"}
              className="mt-1.5 block w-full rounded-xl border border-[#1E2D4A] bg-[#0B1221] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={savingAdd}
              onClick={() => setAddOpen(false)}
            >
              Đóng
            </Button>
            <Button type="submit" size="sm" disabled={savingAdd}>
              {savingAdd ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Đang thêm...</span>
                </>
              ) : (
                <>
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Lưu CTV mới</span>
                </>
              )}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </section>
  );
}
