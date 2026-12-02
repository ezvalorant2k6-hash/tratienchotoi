"use client";

import { Fragment, type MutableRefObject, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Copy,
  FileSpreadsheet,
  Loader2,
  Mail,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  compareDebtBatchesAsc,
  formatBatchDateVN,
  formatDateTimeVN,
  formatVND,
  getBatchDateKey,
  getBatchOverdueDays,
  getTodayDateKeyVN,
  normalizeName,
  shiftDateKey,
} from "@/lib/vietnamese";
import { authFetch } from "@/lib/supabase-browser";
import { Button } from "@/components/ui/button";
import { GoogleSheetConfigurator } from "@/components/GoogleSheetConfigurator";
import { ModalDialog } from "@/components/ModalDialog";
import { MultiPhotoRosterInput } from "@/components/MultiPhotoRosterInput";
import type {
  CapitalDebtLog,
  CapitalMemberSummary,
  FundAuditLog,
  MemberContactInput,
  PublicFund,
  SheetColumnConfig,
} from "@/types/fund";

interface AdminCapitalPanelProps {
  slug: string;
  adminToken: string;
  fund: PublicFund;
  members: CapitalMemberSummary[];
  debtLogs: CapitalDebtLog[];
  quickAmountSlots: number[];
  hideSheetHeaderControls?: boolean;
  sheetActionsRef?: MutableRefObject<{
    syncNow: () => void;
    openConfig: () => void;
  } | null>;
  onSheetSyncingChange?: (syncing: boolean) => void;
  onUpdated: (payload: {
    members: CapitalMemberSummary[];
    debtLogs: CapitalDebtLog[];
    auditLogs?: FundAuditLog[];
  }) => void;
  onFundUpdated: (fund: PublicFund) => void;
  onSlotsUpdated: (slots: number[], auditLogs?: FundAuditLog[]) => void;
  onRefreshAll: () => Promise<void>;
}

const MAX_CUSTOM_SLOTS = 5;

export function AdminCapitalPanel({
  slug,
  adminToken,
  fund,
  members,
  debtLogs,
  quickAmountSlots,
  hideSheetHeaderControls = false,
  sheetActionsRef,
  onSheetSyncingChange,
  onUpdated,
  onFundUpdated,
  onSlotsUpdated,
  onRefreshAll,
}: AdminCapitalPanelProps) {
  const [search, setSearch] = useState("");
  const [onlyIndebted, setOnlyIndebted] = useState(false);
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortKey, setSortKey] = useState<"name" | "total_debt" | "remaining_debt">(
    "name"
  );
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Modal cộng/trừ tiền cho 1 người
  const [adjustTarget, setAdjustTarget] =
    useState<CapitalMemberSummary | null>(null);
  const [adjustSign, setAdjustSign] = useState<1 | -1>(1);
  const [adjustAmountInput, setAdjustAmountInput] = useState("");
  const [adjustNote, setAdjustNote] = useState("");
  const [savingAdjust, setSavingAdjust] = useState(false);

  // Sửa Gmail liên hệ trong dropdown
  const [editingEmailMemberId, setEditingEmailMemberId] = useState<string | null>(
    null
  );
  const [editingEmailValue, setEditingEmailValue] = useState("");
  const [savingEmail, setSavingEmail] = useState(false);

  // Đồng bộ & Cấu hình Google Sheet
  const [sheetModalOpen, setSheetModalOpen] = useState(false);
  const [draftSheetUrl, setDraftSheetUrl] = useState(fund.sheet_url ?? "");
  const [draftSheetConfig, setDraftSheetConfig] =
    useState<SheetColumnConfig | null>(fund.sheet_config ?? null);
  const [syncingSheet, setSyncingSheet] = useState(false);

  // Thêm/xóa 5 mốc tiền nhanh
  const [addingSlot, setAddingSlot] = useState(false);
  const [newSlotInput, setNewSlotInput] = useState("");
  const [savingSlots, setSavingSlots] = useState(false);

  // Modal thêm người mới
  const [addOpen, setAddOpen] = useState(false);
  const [newNamesRaw, setNewNamesRaw] = useState("");
  const [savingAdd, setSavingAdd] = useState(false);

  // Xác nhận xóa người
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Chọn xóa nhiều người
  const [selectingMembers, setSelectingMembers] = useState(false);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [confirmBulkDeleteMembers, setConfirmBulkDeleteMembers] =
    useState(false);
  const [bulkDeletingMembers, setBulkDeletingMembers] = useState(false);

  // Chọn hoàn tác nhiều đợt nợ trong dropdown
  const [bulkDebtMemberId, setBulkDebtMemberId] = useState<string | null>(null);
  const [selectedDebtLogIds, setSelectedDebtLogIds] = useState<string[]>([]);
  const [bulkUndoingDebt, setBulkUndoingDebt] = useState(false);

  useEffect(() => {
    onSheetSyncingChange?.(syncingSheet);
  }, [syncingSheet, onSheetSyncingChange]);

  const OVERDUE_DAYS_THRESHOLD = 7;
  const todayKey = useMemo(() => getTodayDateKeyVN(), []);
  const hasDateFilter = Boolean(dateFrom || dateTo);

  const overdueInfo = useMemo(() => {
    const byMember = new Map<string, { count: number; maxDays: number }>();
    let batchCount = 0;
    let maxDays = 0;

    for (const log of debtLogs) {
      const days = getBatchOverdueDays(log, todayKey);
      if (days >= OVERDUE_DAYS_THRESHOLD) {
        batchCount += 1;
        if (days > maxDays) maxDays = days;
        const prev = byMember.get(log.member_id);
        if (!prev) {
          byMember.set(log.member_id, { count: 1, maxDays: days });
        } else {
          byMember.set(log.member_id, {
            count: prev.count + 1,
            maxDays: Math.max(prev.maxDays, days),
          });
        }
      }
    }

    return {
      byMember,
      batchCount,
      memberCount: byMember.size,
      maxDays,
    };
  }, [debtLogs, todayKey]);

  const logsByMemberId = useMemo(() => {
    const map = new Map<string, CapitalDebtLog[]>();
    for (const log of debtLogs) {
      if (hasDateFilter) {
        const key = getBatchDateKey(log);
        if (!key) continue;
        if (dateFrom && key < dateFrom) continue;
        if (dateTo && key > dateTo) continue;
      }
      const arr = map.get(log.member_id) ?? [];
      arr.push(log);
      map.set(log.member_id, arr);
    }
    for (const arr of map.values()) {
      arr.sort(compareDebtBatchesAsc);
    }
    return map;
  }, [debtLogs, hasDateFilter, dateFrom, dateTo]);

  const displayMembers = useMemo(() => {
    if (!hasDateFilter) return members;
    return members
      .filter((m) => (logsByMemberId.get(m.id)?.length ?? 0) > 0)
      .map((m) => {
        const logs = logsByMemberId.get(m.id) ?? [];
        const rangeTotalDebt = Math.max(
          0,
          logs.reduce((sum, l) => sum + l.delta_amount, 0)
        );
        const rangePaidAmount = logs.reduce(
          (sum, l) =>
            sum + (l.delta_amount > 0 && l.paid_submission_id ? l.delta_amount : 0),
          0
        );
        const rangeRemainingDebt = Math.max(0, rangeTotalDebt - rangePaidAmount);
        return {
          ...m,
          total_debt: rangeTotalDebt,
          paid_amount: rangePaidAmount,
          remaining_debt: rangeRemainingDebt,
        };
      });
  }, [members, hasDateFilter, logsByMemberId]);

  const filteredMembers = useMemo(() => {
    const q = normalizeName(search);
    const base = displayMembers.filter((m) => {
      if (onlyIndebted && m.remaining_debt <= 0) return false;
      if (onlyOverdue && !overdueInfo.byMember.has(m.id)) return false;
      if (q && !normalizeName(m.name).includes(q)) return false;
      return true;
    });

    if (sortKey === "name") return base;

    return [...base].sort((a, b) => {
      const diff =
        sortDir === "desc"
          ? b[sortKey] - a[sortKey]
          : a[sortKey] - b[sortKey];
      return diff;
    });
  }, [displayMembers, search, onlyIndebted, onlyOverdue, overdueInfo.byMember, sortKey, sortDir]);

  const dateRangeTotals = useMemo(() => {
    if (!hasDateFilter) return null;
    return filteredMembers.reduce(
      (acc, m) => {
        acc.totalDebt += m.total_debt;
        acc.remainingDebt += m.remaining_debt;
        return acc;
      },
      { totalDebt: 0, remainingDebt: 0 }
    );
  }, [hasDateFilter, filteredMembers]);

  const toggleSort = (key: "total_debt" | "remaining_debt") => {
    if (sortKey !== key) {
      setSortKey(key);
      setSortDir("desc");
    } else if (sortDir === "desc") {
      setSortDir("asc");
    } else {
      setSortKey("name");
    }
  };

  const toggleExpand = (memberId: string) => {
    setExpandedIds((prev) => ({ ...prev, [memberId]: !prev[memberId] }));
  };

  const openAdjustModal = (member: CapitalMemberSummary) => {
    setAdjustTarget(member);
    setAdjustSign(1);
    setAdjustAmountInput("");
    setAdjustNote("");
    setAddingSlot(false);
    setNewSlotInput("");
  };

  const handleCopyEmail = async (email: string) => {
    try {
      await navigator.clipboard.writeText(email);
      toast.success(`Đã copy Gmail: ${email}`);
    } catch {
      toast.error("Không thể copy tự động.");
    }
  };

  const handleSaveEmail = async (memberId: string) => {
    if (savingEmail) return;
    setSavingEmail(true);
    try {
      const res = await authFetch(
        `/api/funds/${slug}/members/${memberId}?token=${encodeURIComponent(
          adminToken
        )}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: editingEmailValue.trim() || null }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể cập nhật Gmail.");
      }
      onUpdated({
        members: data.capitalMembers,
        debtLogs,
        auditLogs: data.auditLogs,
      });
      setEditingEmailMemberId(null);
      toast.success("Đã cập nhật Gmail liên hệ");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi cập nhật Gmail.");
    } finally {
      setSavingEmail(false);
    }
  };

  const handleSyncSheet = async (
    overrideUrl?: string,
    overrideConfig?: SheetColumnConfig | null
  ) => {
    if (syncingSheet) return;
    const targetUrl = (overrideUrl ?? fund.sheet_url ?? "").trim();
    const targetConfig = overrideConfig ?? fund.sheet_config;

    if (!targetUrl || !targetConfig) {
      setDraftSheetUrl(fund.sheet_url ?? "");
      setDraftSheetConfig(fund.sheet_config ?? null);
      setSheetModalOpen(true);
      return;
    }

    setSyncingSheet(true);
    try {
      const res = await authFetch(
        `/api/funds/${slug}/sheet-sync?token=${encodeURIComponent(adminToken)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            overrideUrl && overrideConfig
              ? { sheetUrl: targetUrl, sheetConfig: targetConfig }
              : {}
          ),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể đồng bộ Google Sheet.");
      }
      if (data.fund) {
        onFundUpdated(data.fund);
      }
      onUpdated({
        members: data.capitalMembers,
        debtLogs: data.debtLogs,
        auditLogs: data.auditLogs,
      });
      const r = data.syncResult as {
        addedMembers: number;
        addedBatches: number;
        updatedBatches?: number;
        removedBatches?: number;
      };
      setSheetModalOpen(false);
      const parts: string[] = [];
      if (r.addedMembers > 0) parts.push(`+${r.addedMembers} người`);
      if (r.addedBatches > 0) parts.push(`+${r.addedBatches} đợt mới`);
      if ((r.updatedBatches ?? 0) > 0) parts.push(`${r.updatedBatches} đợt cập nhật`);
      if ((r.removedBatches ?? 0) > 0) parts.push(`-${r.removedBatches} đợt cũ đã gỡ`);
      if (parts.length === 0) {
        toast.info("Dữ liệu trên Sheet đã khớp hoàn toàn.");
      } else {
        toast.success(`Đã đồng bộ Sheet: ${parts.join(", ")}`);
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Lỗi khi đồng bộ Google Sheet."
      );
    } finally {
      setSyncingSheet(false);
    }
  };

  useEffect(() => {
    if (!sheetActionsRef) return;
    sheetActionsRef.current = {
      syncNow: () => {
        void handleSyncSheet();
      },
      openConfig: () => {
        setDraftSheetUrl(fund.sheet_url ?? "");
        setDraftSheetConfig(fund.sheet_config ?? null);
        setSheetModalOpen(true);
      },
    };
  });

  const saveQuickSlots = async (nextSlots: number[]) => {
    if (savingSlots) return;
    setSavingSlots(true);
    try {
      const res = await authFetch(
        `/api/funds/${slug}/slots?token=${encodeURIComponent(adminToken)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slots: nextSlots }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể lưu mốc tiền.");
      }
      onSlotsUpdated(data.quick_amount_slots, data.auditLogs);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Lỗi khi cập nhật mốc tiền."
      );
    } finally {
      setSavingSlots(false);
    }
  };

  const handleAddSlotValue = async (rawValue: string) => {
    const amount = Math.round(Number(rawValue.replace(/[^\d]/g, "")) || 0);
    if (amount < 1000) {
      toast.error("Mốc tiền nhanh phải từ 1.000đ trở lên.");
      return;
    }
    if (quickAmountSlots.includes(amount)) {
      toast.info("Mốc tiền này đã có sẵn.");
      setAddingSlot(false);
      setNewSlotInput("");
      return;
    }
    if (quickAmountSlots.length >= MAX_CUSTOM_SLOTS) {
      toast.error(`Tối đa ${MAX_CUSTOM_SLOTS} mốc tiền nhanh.`);
      return;
    }
    await saveQuickSlots([...quickAmountSlots, amount]);
    setAddingSlot(false);
    setNewSlotInput("");
    toast.success(`Đã lưu mốc ${formatVND(amount)}`);
  };

  const handleRemoveSlot = async (amountToRemove: number) => {
    await saveQuickSlots(quickAmountSlots.filter((v) => v !== amountToRemove));
  };

  const handleUndoDebt = async (memberId: string, logId: string) => {
    try {
      const res = await authFetch(
        `/api/funds/${slug}/members/${memberId}/debt/undo?token=${encodeURIComponent(
          adminToken
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ logId }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể hoàn tác khoản nợ.");
      }
      onUpdated({
        members: data.capitalMembers,
        debtLogs: data.debtLogs,
        auditLogs: data.auditLogs,
      });
      toast.success(`Đã hoàn tác khoản nợ cho ${data.member?.name ?? ""}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi khi hoàn tác.");
    }
  };

  const handleRestoreMember = async (memberId: string, name: string) => {
    try {
      const res = await authFetch(
        `/api/funds/${slug}/members/${memberId}/restore?token=${encodeURIComponent(
          adminToken
        )}`,
        { method: "POST" }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể khôi phục.");
      }
      onUpdated({
        members: data.capitalMembers,
        debtLogs: data.debtLogs,
        auditLogs: data.auditLogs,
      });
      toast.success(`Đã khôi phục ${name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi khi khôi phục.");
    }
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
      const targetId = adjustTarget.id;
      const targetName = adjustTarget.name;
      const res = await authFetch(
        `/api/funds/${slug}/members/${targetId}/debt?token=${encodeURIComponent(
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

      onUpdated({
        members: data.capitalMembers,
        debtLogs: data.debtLogs,
        auditLogs: data.auditLogs,
      });
      setExpandedIds((prev) => ({ ...prev, [targetId]: true }));
      setAdjustTarget(null);

      const createdLogId = data.log?.id as string | undefined;
      toast.success(
        `${adjustSign > 0 ? "Đã cộng" : "Đã giảm"} ${formatVND(
          numeric
        )} cho ${targetName}`,
        {
          duration: 5000,
          action: createdLogId
            ? {
                label: "Hoàn tác",
                onClick: () => {
                  void handleUndoDebt(targetId, createdLogId);
                },
              }
            : undefined,
        }
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Lỗi khi cập nhật số nợ."
      );
    } finally {
      setSavingAdjust(false);
    }
  };

  const handleUndoAddedMembers = async (addedIds: string[]) => {
    if (addedIds.length === 0) return;
    try {
      for (const id of addedIds) {
        await authFetch(
          `/api/funds/${slug}/members/${id}?token=${encodeURIComponent(
            adminToken
          )}&undo=1`,
          { method: "DELETE" }
        );
      }
      await onRefreshAll();
      toast.success("Đã hoàn tác thêm người mới");
    } catch {
      toast.error("Không thể hoàn tác thao tác thêm người.");
    }
  };

  const handleAddMembers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingAdd) return;
    if (!newNamesRaw.trim()) {
      toast.error("Vui lòng nhập tên cần thêm.");
      return;
    }

    setSavingAdd(true);
    try {
      const res = await authFetch(
        `/api/funds/${slug}/members?token=${encodeURIComponent(adminToken)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rawNames: newNamesRaw }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể thêm người mới.");
      }

      onUpdated({
        members: data.capitalMembers,
        debtLogs: data.debtLogs,
        auditLogs: data.auditLogs,
      });

      const addedIds = Array.isArray(data.addedIds)
        ? (data.addedIds as string[])
        : [];
      if (data.addedCount > 0) {
        toast.success(`Đã thêm ${data.addedCount} người mới.`, {
          duration: 5000,
          action:
            addedIds.length > 0
              ? {
                  label: "Hoàn tác",
                  onClick: () => {
                    void handleUndoAddedMembers(addedIds);
                  },
                }
              : undefined,
        });
      } else if (data.updatedEmails > 0) {
        toast.success(`Đã cập nhật Gmail cho ${data.updatedEmails} người.`);
      } else {
        toast.info("Các tên này đã có trong danh sách.");
      }
      setNewNamesRaw("");
      setAddOpen(false);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Lỗi kết nối khi thêm người."
      );
    } finally {
      setSavingAdd(false);
    }
  };

  const handleDeleteMember = async (memberId: string, name: string) => {
    if (deletingId) return;
    setDeletingId(memberId);
    try {
      const res = await authFetch(
        `/api/funds/${slug}/members/${memberId}?token=${encodeURIComponent(
          adminToken
        )}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Không thể xóa người này.");
      }
      setConfirmDeleteId(null);
      onUpdated({
        members: data.capitalMembers,
        debtLogs: data.debtLogs,
        auditLogs: data.auditLogs,
      });
      toast.success(`Đã xóa ${name}`, {
        duration: 5000,
        action: {
          label: "Hoàn tác",
          onClick: () => {
            void handleRestoreMember(memberId, name);
          },
        },
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi khi xóa.");
    } finally {
      setDeletingId(null);
    }
  };

  const toggleSelectMember = (memberId: string) => {
    setConfirmBulkDeleteMembers(false);
    setSelectedMemberIds((prev) =>
      prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId]
    );
  };

  const handleBulkDeleteMembers = async () => {
    if (bulkDeletingMembers || selectedMemberIds.length === 0) return;
    setBulkDeletingMembers(true);
    try {
      const res = await authFetch(
        `/api/funds/${slug}/members?token=${encodeURIComponent(adminToken)}`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ memberIds: selectedMemberIds }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Không thể xóa các người đã chọn.");
      }
      onUpdated({
        members: data.capitalMembers,
        debtLogs: data.debtLogs,
        auditLogs: data.auditLogs,
      });
      toast.success(`Đã xóa ${data.deletedCount ?? selectedMemberIds.length} người.`);
      setSelectedMemberIds([]);
      setConfirmBulkDeleteMembers(false);
      setSelectingMembers(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi khi xóa hàng loạt.");
    } finally {
      setBulkDeletingMembers(false);
    }
  };

  const toggleSelectDebtLog = (logId: string) => {
    setSelectedDebtLogIds((prev) =>
      prev.includes(logId)
        ? prev.filter((id) => id !== logId)
        : [...prev, logId]
    );
  };

  const handleBulkUndoDebt = async (memberId: string) => {
    if (bulkUndoingDebt || selectedDebtLogIds.length === 0) return;
    setBulkUndoingDebt(true);
    try {
      const res = await authFetch(
        `/api/funds/${slug}/members/${memberId}/debt/undo?token=${encodeURIComponent(
          adminToken
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ logIds: selectedDebtLogIds }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Không thể hoàn tác các đợt đã chọn.");
      }
      onUpdated({
        members: data.capitalMembers,
        debtLogs: data.debtLogs,
        auditLogs: data.auditLogs,
      });
      toast.success(
        `Đã hoàn tác ${data.undoneCount ?? selectedDebtLogIds.length} đợt nợ.`
      );
      setBulkDebtMemberId(null);
      setSelectedDebtLogIds([]);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Lỗi khi hoàn tác nhiều đợt."
      );
    } finally {
      setBulkUndoingDebt(false);
    }
  };

  const numericTypedAmount = Math.round(
    Number(adjustAmountInput.replace(/[^\d]/g, "")) || 0
  );
  const canSaveTypedAsSlot =
    numericTypedAmount >= 1000 &&
    !quickAmountSlots.includes(numericTypedAmount) &&
    quickAmountSlots.length < MAX_CUSTOM_SLOTS;

  const renderMemberDropdownContent = (
    member: CapitalMemberSummary,
    memberLogs: CapitalDebtLog[]
  ) => {
    const isEditingEmail = editingEmailMemberId === member.id;
    const isBulkDebtMode = bulkDebtMemberId === member.id;
    const allDebtSelected =
      memberLogs.length > 0 &&
      memberLogs.every((l) => selectedDebtLogIds.includes(l.id));

    return (
      <div className="rounded-xl border border-slate-800 bg-[#091020] p-3 text-xs space-y-3">
        {/* Gmail liên hệ + Copy nhanh */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-[#0F172A] px-3 py-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Mail className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            {isEditingEmail ? (
              <div className="flex flex-1 flex-wrap items-center gap-1.5">
                <input
                  type="email"
                  value={editingEmailValue}
                  onChange={(e) => setEditingEmailValue(e.target.value)}
                  placeholder="ten@gmail.com"
                  className="min-h-[32px] min-w-[180px] flex-1 rounded-lg border border-sky-400/50 bg-[#060B16] px-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={savingEmail}
                  onClick={() => void handleSaveEmail(member.id)}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-sky-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-sky-400 cursor-pointer"
                >
                  <Check className="h-3 w-3" />
                  <span>Lưu</span>
                </button>
                <button
                  type="button"
                  disabled={savingEmail}
                  onClick={() => setEditingEmailMemberId(null)}
                  className="min-h-[32px] rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 cursor-pointer"
                >
                  Hủy
                </button>
              </div>
            ) : member.email ? (
              <span className="truncate font-medium text-slate-100">
                {member.email}
              </span>
            ) : (
              <span className="text-slate-500">Chưa có Gmail liên hệ</span>
            )}
          </div>

          {!isEditingEmail && (
            <div className="flex shrink-0 items-center gap-1.5">
              {member.email && (
                <button
                  type="button"
                  onClick={() => void handleCopyEmail(member.email!)}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-slate-700 bg-[#091020] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-sky-400/50 hover:text-sky-300 cursor-pointer"
                >
                  <Copy className="h-3 w-3" />
                  <span>Copy Gmail</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setEditingEmailMemberId(member.id);
                  setEditingEmailValue(member.email ?? "");
                }}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-slate-700 bg-[#091020] px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-slate-500 cursor-pointer"
              >
                <Pencil className="h-3 w-3" />
                <span>{member.email ? "Sửa" : "Thêm Gmail"}</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-slate-400">
          <span>Chi tiết các đợt cộng / trừ nợ ({memberLogs.length})</span>
          <div className="flex flex-wrap items-center gap-2">
            {memberLogs.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  if (isBulkDebtMode) {
                    setBulkDebtMemberId(null);
                    setSelectedDebtLogIds([]);
                  } else {
                    setBulkDebtMemberId(member.id);
                    setSelectedDebtLogIds([]);
                  }
                }}
                className={`inline-flex min-h-[28px] items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors duration-200 cursor-pointer ${
                  isBulkDebtMode
                    ? "border-sky-400/50 bg-sky-500/15 text-sky-200"
                    : "border-slate-700 bg-[#0F172A] text-slate-300 hover:border-slate-500"
                }`}
              >
                <CheckSquare className="h-3 w-3" />
                <span>{isBulkDebtMode ? "Xong" : "Chọn nhiều"}</span>
              </button>
            )}
            <span className="tabular-nums text-slate-300">
              Tổng vốn: {formatVND(member.total_debt)}
            </span>
          </div>
        </div>

        {isBulkDebtMode && memberLogs.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-400/25 bg-sky-500/10 px-3 py-2">
            <div className="flex items-center gap-2 text-[11px] text-slate-200">
              <button
                type="button"
                onClick={() =>
                  setSelectedDebtLogIds(
                    allDebtSelected ? [] : memberLogs.map((l) => l.id)
                  )
                }
                className="font-medium text-sky-300 hover:underline cursor-pointer"
              >
                {allDebtSelected ? "Bỏ chọn hết" : "Chọn tất cả"}
              </button>
              <span className="text-slate-400">
                · Đã chọn {selectedDebtLogIds.length}/{memberLogs.length} đợt
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={bulkUndoingDebt || selectedDebtLogIds.length === 0}
                onClick={() => void handleBulkUndoDebt(member.id)}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors duration-200 hover:bg-rose-500 disabled:opacity-50 cursor-pointer"
              >
                {bulkUndoingDebt ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <RotateCcw className="h-3 w-3" />
                )}
                <span>Hoàn tác {selectedDebtLogIds.length} đợt</span>
              </button>
            </div>
          </div>
        )}

        {memberLogs.length === 0 ? (
          <p className="text-slate-500">Chưa có đợt ghi nợ nào cho người này.</p>
        ) : (
          <ul className="space-y-1.5">
            {memberLogs.map((log) => {
              const debtChecked = selectedDebtLogIds.includes(log.id);
              const overdueDays = getBatchOverdueDays(log, todayKey);
              const isOverdue = overdueDays >= OVERDUE_DAYS_THRESHOLD;
              return (
                <li
                  key={log.id}
                  onClick={
                    isBulkDebtMode ? () => toggleSelectDebtLog(log.id) : undefined
                  }
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 transition-colors duration-200 ${
                    isBulkDebtMode ? "cursor-pointer" : ""
                  } ${
                    isBulkDebtMode && debtChecked
                      ? "border-sky-400/50 bg-sky-500/10"
                      : isOverdue
                        ? "border-rose-500/40 bg-rose-500/10"
                        : "border-slate-800/80 bg-[#0F172A]"
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    {isBulkDebtMode && (
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          debtChecked
                            ? "border-sky-400 bg-sky-500 text-slate-950"
                            : "border-slate-600 bg-[#060B16]"
                        }`}
                      >
                        {debtChecked && <Check className="h-3 w-3" />}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`font-semibold tabular-nums ${
                            log.delta_amount > 0
                              ? "text-amber-300"
                              : "text-emerald-300"
                          }`}
                        >
                          {log.delta_amount > 0 ? "+" : ""}
                          {formatVND(log.delta_amount)}
                        </span>
                        {log.batch_date && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-sky-400/25 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-200 tabular-nums">
                            <Calendar className="h-3 w-3 shrink-0 text-sky-400" />
                            <span>{formatBatchDateVN(log.batch_date)}</span>
                          </span>
                        )}
                        <span className="text-slate-200">
                          {log.note || (log.delta_amount > 0 ? "Ghi nợ" : "Giảm nợ")}
                        </span>
                        {log.delta_amount > 0 && (
                          <>
                            <span
                              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${
                                log.paid_submission_id
                                  ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                                  : "border-amber-500/30 bg-amber-500/10 text-amber-300"
                              }`}
                            >
                              {log.paid_submission_id ? "Đã trả" : "Chưa trả"}
                            </span>
                            {isOverdue && (
                              <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300 tabular-nums">
                                <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                                <span>Quá {overdueDays} ngày</span>
                              </span>
                            )}
                          </>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                        {log.batch_date
                          ? `Ghi nhận: ${formatDateTimeVN(log.created_at)}`
                          : formatDateTimeVN(log.created_at)}
                      </div>
                    </div>
                  </div>

                  {!isBulkDebtMode && (
                    <button
                      type="button"
                      onClick={() => void handleUndoDebt(member.id, log.id)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-700 bg-[#091020] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition-colors duration-200 hover:border-sky-400/50 hover:text-sky-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Hoàn tác</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-700/60 bg-[#0F172A]/95 shadow-xl shadow-black/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-50">
            Công nợ từng người ({members.length})
          </h2>
          <p className="text-[11px] text-slate-400">
            Bấm vào tên để xem Gmail, từng đợt nợ và trạng thái thanh toán
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!hideSheetHeaderControls &&
            (fund.sheet_url ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={syncingSheet}
                  onClick={() => void handleSyncSheet()}
                  className="min-h-[38px] border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${syncingSheet ? "animate-spin" : ""}`}
                  />
                  <span>Đồng bộ Sheet</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setDraftSheetUrl(fund.sheet_url ?? "");
                    setDraftSheetConfig(fund.sheet_config ?? null);
                    setSheetModalOpen(true);
                  }}
                  className="min-h-[38px]"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Cấu hình Sheet</span>
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setDraftSheetUrl("");
                  setDraftSheetConfig(null);
                  setSheetModalOpen(true);
                }}
                className="min-h-[38px] border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Kết nối Google Sheet</span>
              </Button>
            ))}

          {members.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSelectingMembers((prev) => !prev);
                setSelectedMemberIds([]);
                setConfirmBulkDeleteMembers(false);
              }}
              className={`min-h-[38px] ${
                selectingMembers
                  ? "border-sky-400/50 bg-sky-500/15 text-sky-200"
                  : ""
              }`}
            >
              <CheckSquare className="h-3.5 w-3.5" />
              <span>{selectingMembers ? "Xong" : "Chọn nhiều"}</span>
            </Button>
          )}

          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() => setAddOpen(true)}
            className="min-h-[38px]"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Thêm người mới</span>
          </Button>
        </div>
      </div>

      {!hideSheetHeaderControls && fund.sheet_url && fund.sheet_last_synced_at && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-emerald-500/5 px-4 py-2 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5 text-emerald-300">
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>
              Đã kết nối Google Sheet · Đồng bộ gần nhất:{" "}
              {formatDateTimeVN(fund.sheet_last_synced_at)}
            </span>
          </span>
          <span>Tự động cập nhật mỗi 6 tiếng</span>
        </div>
      )}

      {/* Cảnh báo đơn quá 7 ngày chưa thanh toán */}
      {overdueInfo.batchCount > 0 && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2.5 border-b border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs"
        >
          <div className="flex items-center gap-2 text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>
              <strong>Cảnh báo quá hạn:</strong> Có{" "}
              <strong className="tabular-nums">{overdueInfo.batchCount} đơn</strong>{" "}
              của{" "}
              <strong className="tabular-nums">{overdueInfo.memberCount} người</strong>{" "}
              đã quá 7 ngày chưa thanh toán (lâu nhất{" "}
              <strong className="tabular-nums">{overdueInfo.maxDays} ngày</strong>).
            </span>
          </div>
          <button
            type="button"
            onClick={() => setOnlyOverdue((prev) => !prev)}
            className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
              onlyOverdue
                ? "border-rose-400 bg-rose-600 text-white hover:bg-rose-500"
                : "border-rose-500/40 bg-[#091020] text-rose-200 hover:bg-rose-500/20"
            }`}
          >
            <span>
              {onlyOverdue
                ? "Đang lọc người quá hạn · Bỏ lọc"
                : `Xem ${overdueInfo.memberCount} người quá hạn`}
            </span>
          </button>
        </div>
      )}

      {/* Bộ lọc nhanh & Khoảng ngày */}
      <div className="space-y-2 border-b border-slate-800 bg-[#091020]/70 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tên..."
              className="min-h-[38px] w-full rounded-lg border border-slate-800 bg-[#060B16] py-1.5 pr-3 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setOnlyIndebted((prev) => !prev)}
            className={`min-h-[38px] rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
              onlyIndebted
                ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                : "border-slate-800 bg-[#060B16] text-slate-300 hover:border-slate-600"
            }`}
          >
            {onlyIndebted ? "Đang lọc: Còn nợ" : "Lọc: Còn nợ"}
          </button>
          {(overdueInfo.memberCount > 0 || onlyOverdue) && (
            <button
              type="button"
              onClick={() => setOnlyOverdue((prev) => !prev)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                onlyOverdue
                  ? "border-rose-400/50 bg-rose-500/20 text-rose-200"
                  : "border-rose-500/30 bg-[#060B16] text-rose-300 hover:border-rose-400/50"
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>
                {onlyOverdue
                  ? `Quá hạn (${overdueInfo.memberCount})`
                  : `Quá hạn ≥ 7n (${overdueInfo.memberCount})`}
              </span>
            </button>
          )}
        </div>

        {/* Lọc theo khoảng ngày vận đơn */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1 font-medium text-slate-400">
            <Calendar className="h-3.5 w-3.5 text-sky-400" />
            <span>Khoảng ngày:</span>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              type="date"
              aria-label="Từ ngày"
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(e) => setDateFrom(e.target.value)}
              className="min-h-[32px] rounded-lg border border-slate-800 bg-[#060B16] px-2 py-1 text-[11px] text-slate-200 focus:border-sky-400 focus:outline-none"
            />
            <span className="text-slate-500">→</span>
            <input
              type="date"
              aria-label="Đến ngày"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(e) => setDateTo(e.target.value)}
              className="min-h-[32px] rounded-lg border border-slate-800 bg-[#060B16] px-2 py-1 text-[11px] text-slate-200 focus:border-sky-400 focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setDateFrom(shiftDateKey(todayKey, -6));
                setDateTo(todayKey);
              }}
              className="min-h-[30px] rounded-md border border-slate-800 bg-[#060B16] px-2 py-1 text-[11px] text-slate-300 hover:border-sky-400/50 hover:text-sky-300 cursor-pointer"
            >
              7 ngày qua
            </button>
            <button
              type="button"
              onClick={() => {
                setDateFrom(`${todayKey.slice(0, 7)}-01`);
                setDateTo(todayKey);
              }}
              className="min-h-[30px] rounded-md border border-slate-800 bg-[#060B16] px-2 py-1 text-[11px] text-slate-300 hover:border-sky-400/50 hover:text-sky-300 cursor-pointer"
            >
              Tháng này
            </button>
            {hasDateFilter && (
              <button
                type="button"
                onClick={() => {
                  setDateFrom("");
                  setDateTo("");
                }}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-slate-700 bg-[#0F172A] px-2 py-1 text-[11px] text-slate-300 hover:border-rose-400/50 hover:text-rose-300 cursor-pointer"
              >
                <X className="h-3 w-3" />
                <span>Xóa ngày</span>
              </button>
            )}
          </div>
          {dateRangeTotals && (
            <span className="ml-auto text-[11px] text-sky-300 tabular-nums">
              Trong kỳ ({filteredMembers.length} người): Tổng{" "}
              <strong>{formatVND(dateRangeTotals.totalDebt)}</strong> · Còn nợ{" "}
              <strong className="text-amber-300">
                {formatVND(dateRangeTotals.remainingDebt)}
              </strong>
            </span>
          )}
        </div>

        {/* Sắp xếp nhanh trên Mobile */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] md:hidden">
          <span className="text-slate-400">Sắp xếp:</span>
          <button
            type="button"
            onClick={() => toggleSort("total_debt")}
            className={`inline-flex min-h-[30px] items-center gap-1 rounded-md border px-2 py-1 font-medium cursor-pointer ${
              sortKey === "total_debt"
                ? "border-sky-400/50 bg-sky-500/15 text-sky-200"
                : "border-slate-800 bg-[#060B16] text-slate-300"
            }`}
          >
            <span>Tổng vốn</span>
            {sortKey === "total_debt" ? (
              sortDir === "desc" ? (
                <ArrowDown className="h-3 w-3" />
              ) : (
                <ArrowUp className="h-3 w-3" />
              )
            ) : (
              <ArrowUpDown className="h-3 w-3 text-slate-500" />
            )}
          </button>
          <button
            type="button"
            onClick={() => toggleSort("remaining_debt")}
            className={`inline-flex min-h-[30px] items-center gap-1 rounded-md border px-2 py-1 font-medium cursor-pointer ${
              sortKey === "remaining_debt"
                ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                : "border-slate-800 bg-[#060B16] text-slate-300"
            }`}
          >
            <span>Còn nợ</span>
            {sortKey === "remaining_debt" ? (
              sortDir === "desc" ? (
                <ArrowDown className="h-3 w-3" />
              ) : (
                <ArrowUp className="h-3 w-3" />
              )
            ) : (
              <ArrowUpDown className="h-3 w-3 text-slate-500" />
            )}
          </button>
        </div>
      </div>

      {selectingMembers && filteredMembers.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-400/25 bg-sky-500/10 px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-slate-200">
            <button
              type="button"
              onClick={() => {
                const visibleIds = filteredMembers.map((m) => m.id);
                const allSelected = visibleIds.every((id) =>
                  selectedMemberIds.includes(id)
                );
                setConfirmBulkDeleteMembers(false);
                setSelectedMemberIds(allSelected ? [] : visibleIds);
              }}
              className="font-medium text-sky-300 hover:underline cursor-pointer"
            >
              {filteredMembers.every((m) => selectedMemberIds.includes(m.id))
                ? "Bỏ chọn hết"
                : "Chọn tất cả"}
            </button>
            <span className="text-slate-400">
              · Đã chọn {selectedMemberIds.length} người
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {confirmBulkDeleteMembers ? (
              <>
                <button
                  type="button"
                  disabled={bulkDeletingMembers || selectedMemberIds.length === 0}
                  onClick={() => void handleBulkDeleteMembers()}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 cursor-pointer"
                >
                  {bulkDeletingMembers ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  <span>Xác nhận xóa {selectedMemberIds.length} người</span>
                </button>
                <button
                  type="button"
                  disabled={bulkDeletingMembers}
                  onClick={() => setConfirmBulkDeleteMembers(false)}
                  className="min-h-[34px] rounded-lg border border-slate-700 bg-[#091020] px-3 py-1 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Hủy
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={selectedMemberIds.length === 0}
                onClick={() => setConfirmBulkDeleteMembers(true)}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1 text-xs font-medium text-rose-200 hover:bg-rose-500/25 disabled:opacity-40 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Xóa {selectedMemberIds.length} người</span>
              </button>
            )}
          </div>
        </div>
      )}

      {filteredMembers.length === 0 ? (
        <div className="px-4 py-8 text-center text-sm text-slate-400">
          {members.length === 0
            ? "Chưa có ai trong danh sách. Kết nối Google Sheet hoặc bấm 'Thêm người mới'."
            : "Không có ai khớp với từ khóa hoặc bộ lọc."}
        </div>
      ) : (
        <>
          {/* Mobile Card View (< md) */}
          <div className="divide-y divide-slate-800/80 md:hidden">
            {filteredMembers.map((member) => {
              const memberLogs = logsByMemberId.get(member.id) ?? [];
              const isExpanded = Boolean(expandedIds[member.id]);
              const isConfirmingDel = confirmDeleteId === member.id;
              const isDeleting = deletingId === member.id;
              const memberChecked = selectedMemberIds.includes(member.id);
              const memberOverdue = overdueInfo.byMember.get(member.id);

              return (
                <div
                  key={member.id}
                  className={`p-3.5 space-y-2.5 ${
                    memberOverdue ? "border-l-2 border-l-rose-500 bg-rose-500/[0.04]" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      {selectingMembers && (
                        <button
                          type="button"
                          onClick={() => toggleSelectMember(member.id)}
                          aria-label={`Chọn ${member.name}`}
                          className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer ${
                            memberChecked
                              ? "border-sky-400 bg-sky-500 text-slate-950"
                              : "border-slate-600 bg-[#060B16]"
                          }`}
                        >
                          {memberChecked && <Check className="h-3.5 w-3.5" />}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          selectingMembers
                            ? toggleSelectMember(member.id)
                            : toggleExpand(member.id)
                        }
                        className="flex min-h-[40px] min-w-0 flex-1 items-center gap-1.5 text-left cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4 shrink-0 text-sky-400" />
                        ) : (
                          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-slate-100">
                              {member.name}
                            </span>
                            {memberOverdue && (
                              <span className="inline-flex items-center gap-0.5 rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300 tabular-nums">
                                <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                                <span>Quá {memberOverdue.maxDays}n</span>
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 tabular-nums">
                            {memberLogs.length} đợt nợ · Đã trả{" "}
                            <span className="text-emerald-300">
                              {formatVND(member.paid_amount)}
                            </span>
                          </div>
                        </div>
                      </button>
                    </div>

                    <div className="shrink-0 text-right tabular-nums">
                      {member.remaining_debt > 0 ? (
                        <span className="inline-flex items-center rounded-md border border-amber-500/35 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300">
                          Nợ {formatVND(member.remaining_debt)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300">
                          {member.total_debt === 0 ? "0đ" : "Đã xong"}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openAdjustModal(member)}
                      className="min-h-[40px] flex-1 border-sky-400/35 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20"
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
                            void handleDeleteMember(member.id, member.name)
                          }
                          className="min-h-[40px] rounded-xl bg-rose-600 px-3.5 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-60 cursor-pointer"
                        >
                          {isDeleting ? "..." : "Xác nhận xóa"}
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[40px] rounded-xl border border-slate-700 px-3 text-xs text-slate-300 cursor-pointer"
                        >
                          Hủy
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(member.id)}
                        aria-label={`Xóa ${member.name}`}
                        className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-800 bg-[#091020] text-slate-400 hover:border-rose-500/40 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  {isExpanded && renderMemberDropdownContent(member, memberLogs)}
                </div>
              );
            })}
          </div>

          {/* Desktop Table View (>= md) */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 bg-[#091020] text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  <th scope="col" className="w-10 px-4 py-2.5 tabular-nums">
                    #
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Họ tên
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("total_debt")}
                      title="Sắp xếp Tổng vốn cao ↔ thấp"
                      className={`inline-flex items-center gap-1 uppercase transition-colors cursor-pointer ${
                        sortKey === "total_debt"
                          ? "text-sky-300"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      <span>Tổng vốn</span>
                      {sortKey === "total_debt" ? (
                        sortDir === "desc" ? (
                          <ArrowDown className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowUp className="h-3.5 w-3.5" />
                        )
                      ) : (
                        <ArrowUpDown className="h-3 w-3 opacity-60" />
                      )}
                    </button>
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right">
                    Đã trả
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("remaining_debt")}
                      title="Sắp xếp Còn nợ cao ↔ thấp"
                      className={`inline-flex items-center gap-1 uppercase transition-colors cursor-pointer ${
                        sortKey === "remaining_debt"
                          ? "text-amber-300"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      <span>Còn nợ</span>
                      {sortKey === "remaining_debt" ? (
                        sortDir === "desc" ? (
                          <ArrowDown className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowUp className="h-3.5 w-3.5" />
                        )
                      ) : (
                        <ArrowUpDown className="h-3 w-3 opacity-60" />
                      )}
                    </button>
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredMembers.map((member, idx) => {
                  const memberLogs = logsByMemberId.get(member.id) ?? [];
                  const isExpanded = Boolean(expandedIds[member.id]);
                  const isConfirmingDel = confirmDeleteId === member.id;
                  const isDeleting = deletingId === member.id;
                  const memberChecked = selectedMemberIds.includes(member.id);
                  const memberOverdue = overdueInfo.byMember.get(member.id);

                  return (
                    <Fragment key={member.id}>
                      <tr
                        className={`transition-colors ${
                          selectingMembers && memberChecked
                            ? "bg-sky-500/10"
                            : isExpanded
                              ? "bg-[#131D33]/70"
                              : memberOverdue
                                ? "bg-rose-500/[0.04] hover:bg-rose-500/[0.08]"
                                : "hover:bg-[#131D33]/40"
                        } ${memberOverdue ? "border-l-2 border-l-rose-500" : ""}`}
                      >
                        <td className="px-4 py-3 text-xs text-slate-400 tabular-nums">
                          {selectingMembers ? (
                            <button
                              type="button"
                              onClick={() => toggleSelectMember(member.id)}
                              aria-label={`Chọn ${member.name}`}
                              className={`inline-flex h-5 w-5 items-center justify-center rounded border transition-colors cursor-pointer ${
                                memberChecked
                                  ? "border-sky-400 bg-sky-500 text-slate-950"
                                  : "border-slate-600 bg-[#060B16]"
                              }`}
                            >
                              {memberChecked && <Check className="h-3.5 w-3.5" />}
                            </button>
                          ) : (
                            idx + 1
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => toggleExpand(member.id)}
                            className="inline-flex items-center gap-1.5 text-left font-medium text-slate-100 hover:text-sky-300 cursor-pointer"
                          >
                            {isExpanded ? (
                              <ChevronDown className="h-4 w-4 text-sky-400" />
                            ) : (
                              <ChevronRight className="h-4 w-4 text-slate-500" />
                            )}
                            <span>{member.name}</span>
                            {memberLogs.length > 0 && (
                              <span className="rounded-full border border-slate-700 bg-[#091020] px-1.5 py-0.5 text-[10px] text-slate-400 tabular-nums">
                                {memberLogs.length} đợt
                              </span>
                            )}
                            {memberOverdue && (
                              <span className="inline-flex items-center gap-0.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300 tabular-nums">
                                <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                                <span>Quá {memberOverdue.maxDays}n</span>
                              </span>
                            )}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right text-xs text-slate-300 tabular-nums whitespace-nowrap">
                          {formatVND(member.total_debt)}
                        </td>
                        <td className="px-4 py-3 text-right text-xs text-emerald-300 tabular-nums whitespace-nowrap">
                          {formatVND(member.paid_amount)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                          {member.remaining_debt > 0 ? (
                            <span className="inline-flex items-center rounded-md border border-amber-500/35 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
                              {formatVND(member.remaining_debt)}
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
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
                              className="min-h-[36px] border-sky-400/35 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 hover:text-sky-200"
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
                                    void handleDeleteMember(
                                      member.id,
                                      member.name
                                    )
                                  }
                                  className="min-h-[36px] rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-60 cursor-pointer"
                                >
                                  {isDeleting ? "..." : "Xóa"}
                                </button>
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="min-h-[36px] rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                                >
                                  Hủy
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(member.id)}
                                title="Xóa người này"
                                aria-label={`Xóa ${member.name}`}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 bg-[#091020] text-slate-400 hover:border-rose-500/40 hover:text-rose-300 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-[#0B1325]">
                          <td colSpan={6} className="px-6 py-3">
                            {renderMemberDropdownContent(member, memberLogs)}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Modal cộng / trừ tiền nhanh với 5 mốc tùy chỉnh */}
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
            <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#091020] px-3.5 py-2.5 text-xs tabular-nums">
              <span className="text-slate-400">Dư nợ hiện tại</span>
              <span className="font-semibold text-amber-300">
                {formatVND(adjustTarget.remaining_debt)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAdjustSign(1)}
                className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold transition cursor-pointer ${
                  adjustSign === 1
                    ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                    : "border-slate-800 bg-[#091020] text-slate-400 hover:text-slate-200"
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Cộng nợ mới</span>
              </button>
              <button
                type="button"
                onClick={() => setAdjustSign(-1)}
                className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold transition cursor-pointer ${
                  adjustSign === -1
                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                    : "border-slate-800 bg-[#091020] text-slate-400 hover:text-slate-200"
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
                placeholder="Nhập số tiền..."
                className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#091020] px-3.5 py-2.5 text-base font-semibold text-slate-100 tabular-nums placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />

              {/* Khu vực 5 mốc tiền tự cài lưu theo link quản trị */}
              <div className="mt-2.5 space-y-2 rounded-xl border border-slate-800/80 bg-[#091020]/70 p-2.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>
                    Mốc tiền nhanh ({quickAmountSlots.length}/{MAX_CUSTOM_SLOTS})
                  </span>
                  {canSaveTypedAsSlot && (
                    <button
                      type="button"
                      disabled={savingSlots}
                      onClick={() => void handleAddSlotValue(adjustAmountInput)}
                      className="font-medium text-sky-300 hover:underline cursor-pointer"
                    >
                      + Lưu {formatVND(numericTypedAmount)}
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {quickAmountSlots.map((slot) => (
                    <div
                      key={slot}
                      className="inline-flex items-center overflow-hidden rounded-lg border border-slate-700 bg-[#0F172A] text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => setAdjustAmountInput(String(slot))}
                        className="px-2.5 py-1.5 font-medium text-slate-100 hover:bg-sky-500/20 hover:text-sky-300 tabular-nums cursor-pointer"
                      >
                        {formatVND(slot)}
                      </button>
                      <button
                        type="button"
                        disabled={savingSlots}
                        onClick={() => void handleRemoveSlot(slot)}
                        aria-label={`Xóa mốc ${formatVND(slot)}`}
                        className="border-l border-slate-700 px-1.5 py-1.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}

                  {quickAmountSlots.length < MAX_CUSTOM_SLOTS && !addingSlot && (
                    <button
                      type="button"
                      onClick={() => setAddingSlot(true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-600 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:border-sky-400 hover:text-sky-300 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Thêm mốc</span>
                    </button>
                  )}
                </div>

                {addingSlot && (
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={newSlotInput}
                      onChange={(e) =>
                        setNewSlotInput(e.target.value.replace(/[^\d]/g, ""))
                      }
                      placeholder="VD: 135000"
                      className="min-h-[34px] flex-1 rounded-lg border border-slate-700 bg-[#060B16] px-2.5 py-1 text-xs text-slate-100 tabular-nums placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={savingSlots}
                      onClick={() => void handleAddSlotValue(newSlotInput)}
                    >
                      Lưu
                    </Button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingSlot(false);
                        setNewSlotInput("");
                      }}
                      className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      Hủy
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Ghi chú / Mã vận đơn (tùy chọn)
              </label>
              <input
                type="text"
                maxLength={120}
                value={adjustNote}
                onChange={(e) => setAdjustNote(e.target.value)}
                placeholder="VD: VĐ105 - Lô hàng 01/12"
                className="mt-1.5 block min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#091020] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={savingAdjust}
                onClick={() => setAdjustTarget(null)}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={savingAdjust}>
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

      {/* Modal thêm người mới */}
      <ModalDialog
        open={addOpen}
        onClose={() => {
          if (!savingAdd) setAddOpen(false);
        }}
        title="Thêm người mới"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleAddMembers} className="space-y-4">
          <MultiPhotoRosterInput
            maxImages={5}
            buttonLabel="Quét ảnh danh sách (AI)"
            onMembersExtracted={(names, contacts?: MemberContactInput[]) => {
              const incoming =
                contacts && contacts.length > 0
                  ? contacts.map((c) =>
                      c.email ? `${c.name} - ${c.email}` : c.name
                    )
                  : names;
              const existing = newNamesRaw
                .split(/\r?\n/)
                .map((s) => s.trim())
                .filter(Boolean);
              const merged = Array.from(new Set([...existing, ...incoming]));
              setNewNamesRaw(merged.join("\n"));
            }}
          />

          <div>
            <label className="block text-xs font-medium text-slate-300">
              Danh sách tên &amp; Gmail (mỗi người 1 dòng)
            </label>
            <textarea
              rows={5}
              value={newNamesRaw}
              onChange={(e) => setNewNamesRaw(e.target.value)}
              placeholder={"Nguyễn Văn An - an@gmail.com\nTrần Thị Bình"}
              className="mt-1.5 block w-full rounded-xl border border-slate-700 bg-[#091020] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={savingAdd}
              onClick={() => setAddOpen(false)}
            >
              Đóng
            </Button>
            <Button type="submit" disabled={savingAdd}>
              {savingAdd ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Đang thêm...</span>
                </>
              ) : (
                <>
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Lưu danh sách</span>
                </>
              )}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal Cấu hình Google Sheet */}
      <ModalDialog
        open={sheetModalOpen}
        onClose={() => {
          if (!syncingSheet) setSheetModalOpen(false);
        }}
        title="Cấu hình & Đồng bộ Google Sheet"
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-4">
          <GoogleSheetConfigurator
            initialUrl={draftSheetUrl}
            initialConfig={draftSheetConfig}
            onChange={({ sheetUrl, sheetConfig }) => {
              setDraftSheetUrl(sheetUrl);
              setDraftSheetConfig(sheetConfig);
            }}
          />

          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={syncingSheet}
              onClick={() => setSheetModalOpen(false)}
            >
              Đóng
            </Button>
            <Button
              type="button"
              variant="emerald"
              disabled={syncingSheet || !draftSheetUrl.trim() || !draftSheetConfig}
              onClick={() => void handleSyncSheet(draftSheetUrl, draftSheetConfig)}
            >
              {syncingSheet ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Đang đồng bộ...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Lưu &amp; Đồng bộ ngay</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </ModalDialog>
    </section>
  );
}
