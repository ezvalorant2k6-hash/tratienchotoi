"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { getSpreadsheetColumnLabel } from "@/lib/google-sheet";
import { formatBatchDateVN, formatVND } from "@/lib/vietnamese";
import { Button } from "@/components/ui/button";
import type { SheetColumnConfig, SheetDateFormat } from "@/types/fund";

interface PreviewRow {
  rowIndex: number;
  name: string;
  email: string | null;
  amount: number;
  note: string | null;
  batchDate: string | null;
}

interface GoogleSheetConfiguratorProps {
  initialUrl?: string | null;
  initialConfig?: SheetColumnConfig | null;
  onChange: (value: {
    sheetUrl: string;
    sheetConfig: SheetColumnConfig | null;
    totalValidRows: number;
  }) => void;
}

export function GoogleSheetConfigurator({
  initialUrl = "",
  initialConfig = null,
  onChange,
}: GoogleSheetConfiguratorProps) {
  const [url, setUrl] = useState(initialUrl ?? "");
  const [columnCount, setColumnCount] = useState(0);
  const [detectedDateOrder, setDetectedDateOrder] = useState<"dmy" | "mdy">("dmy");
  const [config, setConfig] = useState<SheetColumnConfig | null>(initialConfig);
  const [previewItems, setPreviewItems] = useState<PreviewRow[]>([]);
  const [totalValidRows, setTotalValidRows] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runPreview = async (customConfig?: SheetColumnConfig) => {
    const trimmed = url.trim();
    if (!trimmed) {
      setError("Vui lòng dán đường link Google Sheet.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/sheets/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sheetUrl: trimmed,
          ...(customConfig ? { customConfig } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể đọc Google Sheet.");
      }

      const nextConfig = data.detectedConfig as SheetColumnConfig;
      const count = Number(data.totalValidRows ?? 0);
      const nextColCount = Number(
        data.columnCount ?? (Array.isArray(data.headers) ? data.headers.length : 0)
      );
      setColumnCount(Math.max(nextColCount, 1));
      setDetectedDateOrder(data.detectedDateOrder === "mdy" ? "mdy" : "dmy");
      setConfig(nextConfig);
      setPreviewItems(Array.isArray(data.previewItems) ? data.previewItems : []);
      setTotalValidRows(count);
      onChange({
        sheetUrl: trimmed,
        sheetConfig: nextConfig,
        totalValidRows: count,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Không thể đọc Google Sheet.";
      setError(message);
      setConfig(null);
      setPreviewItems([]);
      setTotalValidRows(0);
      onChange({
        sheetUrl: trimmed,
        sheetConfig: null,
        totalValidRows: 0,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleColumnChange = (
    field: "nameCol" | "amountCol" | "noteCol" | "emailCol" | "dateCol",
    rawValue: string
  ) => {
    if (!config) return;
    const parsed = rawValue === "" ? null : Number(rawValue);
    const nextConfig: SheetColumnConfig = {
      ...config,
      [field]:
        field === "nameCol" || field === "amountCol"
          ? parsed ?? 0
          : parsed,
    };
    setConfig(nextConfig);
    void runPreview(nextConfig);
  };

  const handleDateFormatChange = (rawFormat: string) => {
    if (!config) return;
    const nextFormat: SheetDateFormat =
      rawFormat === "dmy" || rawFormat === "mdy" ? rawFormat : "auto";
    const nextConfig: SheetColumnConfig = {
      ...config,
      dateFormat: nextFormat,
    };
    setConfig(nextConfig);
    void runPreview(nextConfig);
  };

  const columnIndices = Array.from({ length: columnCount }, (_, idx) => idx);

  // Tự tải xem trước khi mở cài đặt của đợt thu đã kết nối Sheet trước đó
  useEffect(() => {
    if (initialUrl && initialConfig && columnCount === 0) {
      void runPreview(initialConfig);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-3 rounded-xl border border-slate-800 bg-[#091020] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 text-sm font-medium text-slate-200">
          <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
          <span>Kết nối Google Sheet vận đơn</span>
        </div>
        <span className="text-[11px] text-slate-400">
          Tự động cập nhật mỗi 6 tiếng
        </span>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="url"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            if (error) setError(null);
            if (config) {
              setConfig(null);
              setPreviewItems([]);
              onChange({
                sheetUrl: e.target.value.trim(),
                sheetConfig: null,
                totalValidRows: 0,
              });
            }
          }}
          placeholder="https://docs.google.com/spreadsheets/d/..."
          className="min-h-[42px] flex-1 rounded-xl border border-slate-700 bg-[#060B16] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
        />
        <Button
          type="button"
          variant="emerald"
          disabled={loading}
          onClick={() => void runPreview()}
          className="min-h-[42px] shrink-0"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Đang đọc...</span>
            </>
          ) : (
            <>
              <RefreshCw className="h-4 w-4" />
              <span>Kiểm tra Sheet</span>
            </>
          )}
        </Button>
      </div>

      <p className="text-[11px] text-slate-400">
        Bật quyền Chia sẻ: <span className="text-slate-200">Ai có đường liên kết đều xem được</span>.
      </p>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {config && columnCount > 0 && (
        <div className="space-y-3 border-t border-slate-800 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Đã đọc thấy {totalValidRows} dòng vận đơn hợp lệ
            </span>
          </div>

          <div className="space-y-2.5">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-medium text-slate-400">
                  Cột Họ tên <span className="text-rose-400">*</span>
                </label>
                <select
                  value={config.nameCol}
                  onChange={(e) => handleColumnChange("nameCol", e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-700 bg-[#060B16] px-2.5 py-1.5 text-xs text-slate-100 transition-colors duration-200 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20 cursor-pointer"
                >
                  {columnIndices.map((idx) => (
                    <option key={idx} value={idx}>
                      {getSpreadsheetColumnLabel(idx)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-400">
                  Cột Tiền vốn <span className="text-rose-400">*</span>
                </label>
                <select
                  value={config.amountCol}
                  onChange={(e) => handleColumnChange("amountCol", e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-700 bg-[#060B16] px-2.5 py-1.5 text-xs text-slate-100 transition-colors duration-200 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20 cursor-pointer"
                >
                  {columnIndices.map((idx) => (
                    <option key={idx} value={idx}>
                      {getSpreadsheetColumnLabel(idx)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-medium text-slate-400">
                  Cột Ngày vận đơn
                </label>
                <select
                  value={config.dateCol ?? ""}
                  onChange={(e) => handleColumnChange("dateCol", e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-700 bg-[#060B16] px-2.5 py-1.5 text-xs text-slate-100 transition-colors duration-200 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20 cursor-pointer"
                >
                  <option value="">-- Không chọn --</option>
                  {columnIndices.map((idx) => (
                    <option key={idx} value={idx}>
                      {getSpreadsheetColumnLabel(idx)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-400">
                  Kiểu đọc ngày trên Sheet
                </label>
                <select
                  value={config.dateFormat ?? "auto"}
                  disabled={config.dateCol === undefined || config.dateCol === null}
                  onChange={(e) => handleDateFormatChange(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-700 bg-[#060B16] px-2.5 py-1.5 text-xs text-slate-100 transition-colors duration-200 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20 disabled:opacity-50 cursor-pointer"
                >
                  <option value="auto">
                    Tự động ({detectedDateOrder === "mdy" ? "MM/DD/YYYY" : "DD/MM/YYYY"})
                  </option>
                  <option value="dmy">DD/MM/YYYY (Việt Nam)</option>
                  <option value="mdy">MM/DD/YYYY (Mỹ / Google Sheets)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-400">
                  Cột Mã vận đơn / Ghi chú
                </label>
                <select
                  value={config.noteCol ?? ""}
                  onChange={(e) => handleColumnChange("noteCol", e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-700 bg-[#060B16] px-2.5 py-1.5 text-xs text-slate-100 transition-colors duration-200 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20 cursor-pointer"
                >
                  <option value="">-- Không chọn --</option>
                  {columnIndices.map((idx) => (
                    <option key={idx} value={idx}>
                      {getSpreadsheetColumnLabel(idx)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-400">
                  Cột Gmail liên hệ
                </label>
                <select
                  value={config.emailCol ?? ""}
                  onChange={(e) => handleColumnChange("emailCol", e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-700 bg-[#060B16] px-2.5 py-1.5 text-xs text-slate-100 transition-colors duration-200 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20 cursor-pointer"
                >
                  <option value="">-- Không chọn --</option>
                  {columnIndices.map((idx) => (
                    <option key={idx} value={idx}>
                      {getSpreadsheetColumnLabel(idx)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {previewItems.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#060B16]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="whitespace-nowrap px-3 py-2">Ngày</th>
                    <th className="whitespace-nowrap px-3 py-2">Họ tên</th>
                    <th className="whitespace-nowrap px-3 py-2">Gmail</th>
                    <th className="whitespace-nowrap px-3 py-2">Vận đơn / Ghi chú</th>
                    <th className="whitespace-nowrap px-3 py-2 text-right">Tiền vốn</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {previewItems.map((row) => (
                    <tr key={row.rowIndex}>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                        {row.batchDate ? (
                          <span className="inline-flex rounded-md border border-sky-400/25 bg-sky-500/10 px-1.5 py-0.5 text-[11px] font-medium text-sky-200 tabular-nums">
                            {formatBatchDateVN(row.batchDate)}
                          </span>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-medium text-slate-100">
                        {row.name}
                      </td>
                      <td className="px-3 py-2 text-slate-400">
                        {row.email || "—"}
                      </td>
                      <td className="px-3 py-2 text-slate-300">
                        {row.note || "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-semibold text-amber-300 tabular-nums">
                        {formatVND(row.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
