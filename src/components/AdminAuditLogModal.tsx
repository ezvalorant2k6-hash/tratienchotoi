"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  FileSpreadsheet,
  History,
  Mail,
  Pencil,
  PlusCircle,
  RotateCcw,
  Search,
  Settings,
  SlidersHorizontal,
  Trash2,
  UserMinus,
  UserPlus,
} from "lucide-react";
import { formatDateTimeVN, formatVND, normalizeName } from "@/lib/vietnamese";
import { ModalDialog } from "@/components/ModalDialog";
import type { AuditLogAction, FundAuditLog } from "@/types/fund";

interface AdminAuditLogModalProps {
  open: boolean;
  onClose: () => void;
  logs: FundAuditLog[];
}

function getActionMeta(action: AuditLogAction): {
  label: string;
  badgeClass: string;
  Icon: typeof History;
} {
  switch (action) {
    case "add_member":
      return {
        label: "Thêm người",
        badgeClass: "border-sky-400/30 bg-sky-500/15 text-sky-300",
        Icon: UserPlus,
      };
    case "delete_member":
      return {
        label: "Xóa người",
        badgeClass: "border-rose-400/30 bg-rose-500/15 text-rose-300",
        Icon: UserMinus,
      };
    case "restore_member":
      return {
        label: "Khôi phục người",
        badgeClass: "border-emerald-400/30 bg-emerald-500/15 text-emerald-300",
        Icon: RotateCcw,
      };
    case "update_member_email":
      return {
        label: "Sửa Gmail",
        badgeClass: "border-sky-400/30 bg-sky-500/15 text-sky-300",
        Icon: Mail,
      };
    case "adjust_debt":
      return {
        label: "Điều chỉnh nợ",
        badgeClass: "border-amber-400/30 bg-amber-500/15 text-amber-300",
        Icon: PlusCircle,
      };
    case "undo_debt":
      return {
        label: "Hoàn tác nợ",
        badgeClass: "border-slate-500/40 bg-slate-700/40 text-slate-200",
        Icon: RotateCcw,
      };
    case "approve_submission":
      return {
        label: "Duyệt bill",
        badgeClass: "border-emerald-400/30 bg-emerald-500/15 text-emerald-300",
        Icon: CheckCircle2,
      };
    case "edit_submission":
      return {
        label: "Sửa số tiền bill",
        badgeClass: "border-sky-400/30 bg-sky-500/15 text-sky-300",
        Icon: Pencil,
      };
    case "delete_submission":
      return {
        label: "Xóa bill",
        badgeClass: "border-rose-400/30 bg-rose-500/15 text-rose-300",
        Icon: Trash2,
      };
    case "restore_submission":
    case "undo_submission":
      return {
        label: "Hoàn tác bill",
        badgeClass: "border-emerald-400/30 bg-emerald-500/15 text-emerald-300",
        Icon: RotateCcw,
      };
    case "update_slots":
      return {
        label: "Cập nhật mốc tiền",
        badgeClass: "border-sky-400/30 bg-sky-500/15 text-sky-300",
        Icon: SlidersHorizontal,
      };
    case "sync_sheet":
      return {
        label: "Đồng bộ Sheet",
        badgeClass: "border-emerald-400/30 bg-emerald-500/15 text-emerald-300",
        Icon: FileSpreadsheet,
      };
    case "update_fund":
      return {
        label: "Cài đặt đợt thu",
        badgeClass: "border-sky-400/30 bg-sky-500/15 text-sky-300",
        Icon: Settings,
      };
    case "add_admin":
      return {
        label: "Thêm quản trị viên",
        badgeClass: "border-emerald-400/30 bg-emerald-500/15 text-emerald-300",
        Icon: UserPlus,
      };
    case "remove_admin":
      return {
        label: "Gỡ quản trị viên",
        badgeClass: "border-rose-400/30 bg-rose-500/15 text-rose-300",
        Icon: UserMinus,
      };
  }
}

export function AdminAuditLogModal({
  open,
  onClose,
  logs,
}: AdminAuditLogModalProps) {
  const [query, setQuery] = useState("");

  const filteredLogs = useMemo(() => {
    const q = normalizeName(query);
    if (!q) return logs;
    return logs.filter((log) => {
      const meta = getActionMeta(log.action);
      const haystack = normalizeName(
        [
          meta.label,
          log.target_name ?? "",
          log.detail ?? "",
          log.actor_email ?? "",
        ].join(" ")
      );
      return haystack.includes(q);
    });
  }, [logs, query]);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={`Nhật ký quản trị (${logs.length})`}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-3">
        {logs.length > 0 && (
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên thành viên, mã vận đơn hoặc thao tác..."
              className="min-h-[38px] w-full rounded-xl border border-slate-800 bg-[#060B16] py-1.5 pr-3 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>
        )}

        {filteredLogs.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-10 text-center text-xs text-slate-400">
            <History className="h-6 w-6 text-slate-500" />
            <p>
              {logs.length === 0
                ? "Chưa có thao tác nào được ghi lại."
                : "Không tìm thấy nhật ký khớp với từ khóa."}
            </p>
          </div>
        ) : (
          <ul className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
            {filteredLogs.map((log) => {
              const meta = getActionMeta(log.action);
              const Icon = meta.Icon;

              return (
                <li
                  key={log.id}
                  className="rounded-xl border border-slate-800 bg-[#091020] px-3.5 py-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${meta.badgeClass}`}
                      >
                        <Icon className="h-3 w-3" />
                        <span>{meta.label}</span>
                      </span>
                      {log.target_name && (
                        <span className="font-semibold text-slate-100">
                          {log.target_name}
                        </span>
                      )}
                    </div>

                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {formatDateTimeVN(log.created_at)}
                    </span>
                  </div>

                  {(log.amount !== null || log.detail || log.actor_email) && (
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-slate-400">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        {log.detail && (
                          <span className="break-words text-slate-300">{log.detail}</span>
                        )}
                        {log.actor_email && (
                          <span className="inline-flex items-center rounded-md border border-slate-700/80 bg-slate-800/70 px-1.5 py-0.5 text-[10px] text-slate-300">
                            Bởi {log.actor_email}
                          </span>
                        )}
                      </div>
                      {log.amount !== null && log.amount !== undefined && (
                        <span
                          className={`font-semibold tabular-nums ${
                            log.amount > 0
                              ? "text-amber-300"
                              : log.amount < 0
                                ? "text-emerald-300"
                                : "text-slate-200"
                          }`}
                        >
                          {log.action === "adjust_debt" ||
                          log.action === "undo_debt"
                            ? `${log.amount > 0 ? "+" : ""}${formatVND(
                                log.amount
                              )}`
                            : formatVND(Math.abs(log.amount))}
                        </span>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </ModalDialog>
  );
}
