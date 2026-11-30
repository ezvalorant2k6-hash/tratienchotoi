"use client";

import { useState } from "react";
import { Download, Maximize2, QrCode, Copy, Check } from "lucide-react";
import { toast } from "sonner";
import { formatVND } from "@/lib/vietnamese";
import type { PublicFund } from "@/types/fund";
import { ModalDialog } from "./ModalDialog";

interface StickyQrCardProps {
  fund: PublicFund;
}

export function StickyQrCard({ fund }: StickyQrCardProps) {
  const [zoomOpen, setZoomOpen] = useState(false);
  const [copiedAcc, setCopiedAcc] = useState(false);
  const isCapitalMode = fund.mode === "capital" || fund.amount_per_person <= 0;

  const handleCopyAccount = async () => {
    if (!fund.qr_account_number) return;
    try {
      await navigator.clipboard.writeText(fund.qr_account_number);
      setCopiedAcc(true);
      toast.success("Đã copy số tài khoản");
      setTimeout(() => setCopiedAcc(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <>
      <aside className="overflow-hidden rounded-2xl border border-slate-700/60 bg-[#0F172A]/95 shadow-xl shadow-black/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] lg:sticky lg:top-6">
        <div className="h-1 w-full bg-gradient-to-r from-sky-500 via-blue-500 to-emerald-400" />

        {/* Mobile-first compact QR bar (< sm) */}
        <div className="flex items-center justify-between gap-3 p-3.5 sm:hidden">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              aria-label="Phóng to mã QR"
              className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-slate-600/80 bg-white p-1 cursor-pointer"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={fund.qr_image_url}
                alt={`Mã QR ${fund.title}`}
                className="h-full w-full object-contain"
              />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center rounded-full border border-sky-400/30 bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-300 tabular-nums">
                  {isCapitalMode ? "Thu hồi vốn" : formatVND(fund.amount_per_person)}
                </span>
              </div>
              <p className="mt-1 truncate text-xs text-slate-300">
                {fund.qr_recipient_name || fund.qr_bank_name || "Chuyển khoản qua mã QR"}
              </p>
              {fund.qr_account_number && (
                <button
                  type="button"
                  onClick={handleCopyAccount}
                  className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-slate-400 hover:text-sky-300 cursor-pointer"
                >
                  <span>{fund.qr_account_number}</span>
                  {copiedAcc ? (
                    <Check className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setZoomOpen(true)}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 active:scale-[0.98] cursor-pointer"
          >
            <QrCode className="h-3.5 w-3.5" />
            <span>Mở mã QR</span>
          </button>
        </div>

        {/* Desktop & Tablet full sticky QR card (>= sm) */}
        <div className="hidden p-4 sm:block">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <QrCode className="h-3.5 w-3.5 text-sky-400" />
              <span>Mã QR nhận tiền</span>
            </div>
            <span className="inline-flex items-center rounded-full border border-sky-400/30 bg-sky-500/15 px-2.5 py-0.5 text-xs font-semibold text-sky-300 tabular-nums">
              {isCapitalMode ? "Thu hồi vốn" : formatVND(fund.amount_per_person)}
            </span>
          </div>

          <div className="mt-3 flex flex-col items-stretch gap-3.5">
            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              className="group relative mx-auto w-44 shrink-0 overflow-hidden rounded-xl border border-slate-600/80 bg-white p-1.5 transition hover:border-sky-400 cursor-pointer"
              aria-label="Phóng to mã QR"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={fund.qr_image_url}
                alt={`Mã QR chuyển khoản ${fund.title}`}
                className="aspect-square w-full object-contain transition duration-200 group-hover:scale-[1.03]"
              />
              <span className="absolute right-1.5 bottom-1.5 inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-900/90 px-1.5 py-0.5 text-[10px] font-medium text-slate-100 shadow-xs">
                <Maximize2 className="h-2.5 w-2.5 text-sky-400" />
                Phóng to
              </span>
            </button>

            <div className="min-w-0 flex-1 space-y-2 text-xs">
              {!isCapitalMode && (
                <div className="rounded-xl border border-sky-400/25 bg-sky-500/10 px-3 py-2">
                  <div className="text-[11px] font-medium text-sky-300">
                    Số tiền mỗi người
                  </div>
                  <div className="mt-0.5 text-base font-bold text-slate-100 tabular-nums">
                    {formatVND(fund.amount_per_person)}
                  </div>
                </div>
              )}

              {(fund.qr_recipient_name ||
                fund.qr_account_number ||
                fund.qr_bank_name) && (
                <div className="space-y-1 rounded-xl border border-slate-800 bg-[#091020] px-2.5 py-2 text-[11px]">
                  {fund.qr_recipient_name && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">Người nhận</span>
                      <span className="truncate font-medium text-slate-100">
                        {fund.qr_recipient_name}
                      </span>
                    </div>
                  )}
                  {fund.qr_bank_name && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">Ngân hàng</span>
                      <span className="truncate font-medium text-slate-100">
                        {fund.qr_bank_name}
                      </span>
                    </div>
                  )}
                  {fund.qr_account_number && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">STK</span>
                      <button
                        type="button"
                        onClick={handleCopyAccount}
                        className="inline-flex items-center gap-1 font-mono font-medium text-slate-100 hover:text-sky-300 hover:underline cursor-pointer"
                      >
                        <span>{fund.qr_account_number}</span>
                        {copiedAcc ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3 text-slate-400" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {fund.description && (
                <div className="rounded-xl border border-slate-800 bg-[#091020] px-2.5 py-2 text-[11px] text-slate-300">
                  <span className="font-semibold text-slate-100">
                    Ghi chú CK:{" "}
                  </span>
                  {fund.description}
                </div>
              )}

              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setZoomOpen(true)}
                  className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-[#091020] px-2.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-[#131D33] active:scale-[0.98] cursor-pointer"
                >
                  <Maximize2 className="h-3.5 w-3.5 text-sky-400" />
                  Xem lớn
                </button>
                <a
                  href={fund.qr_image_url}
                  download={`qr-${fund.slug}.png`}
                  className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-[#091020] px-2.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-[#131D33] active:scale-[0.98] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-slate-400" />
                  Tải QR
                </a>
              </div>
            </div>
          </div>
        </div>
      </aside>

      <ModalDialog
        open={zoomOpen}
        onClose={() => setZoomOpen(false)}
        title={
          isCapitalMode
            ? "Mã QR — Thu hồi vốn"
            : `Mã QR — ${formatVND(fund.amount_per_person)}`
        }
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-3 text-center">
          <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-white p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={fund.qr_image_url}
              alt={`Mã QR chuyển khoản ${fund.title}`}
              className="mx-auto max-h-80 w-full object-contain"
            />
          </div>
          {!isCapitalMode && (
            <div className="inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-500/15 px-3.5 py-1.5 text-sm font-semibold text-sky-300 tabular-nums">
              <span>Số tiền:</span>
              <span>{formatVND(fund.amount_per_person)}</span>
            </div>
          )}
          {fund.description && (
            <p className="text-xs text-slate-400">
              Nội dung / ghi chú:{" "}
              <span className="font-medium text-slate-100">
                {fund.description}
              </span>
            </p>
          )}
          <div className="pt-1">
            <a
              href={fund.qr_image_url}
              download={`qr-${fund.slug}.png`}
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#091020] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-[#131D33] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-sky-400" />
              <span>Tải ảnh mã QR về máy</span>
            </a>
          </div>
        </div>
      </ModalDialog>
    </>
  );
}
