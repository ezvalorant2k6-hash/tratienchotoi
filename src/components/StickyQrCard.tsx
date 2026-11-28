"use client";

import { useState } from "react";
import { Download, Maximize2, QrCode, Copy, Check } from "lucide-react";
import { formatVND } from "@/lib/vietnamese";
import type { PublicFund } from "@/types/fund";
import { ModalDialog } from "./ModalDialog";

interface StickyQrCardProps {
  fund: PublicFund;
}

export function StickyQrCard({ fund }: StickyQrCardProps) {
  const [zoomOpen, setZoomOpen] = useState(false);
  const [copiedAcc, setCopiedAcc] = useState(false);

  const handleCopyAccount = async () => {
    if (!fund.qr_account_number) return;
    try {
      await navigator.clipboard.writeText(fund.qr_account_number);
      setCopiedAcc(true);
      setTimeout(() => setCopiedAcc(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <>
      <aside className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm lg:sticky lg:top-6">
        <div className="h-1 w-full bg-gradient-to-r from-emerald-500 to-teal-500" />
        <div className="p-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <QrCode className="h-3.5 w-3.5 text-emerald-600" />
              <span>Mã QR nhận tiền</span>
            </div>
            <span className="inline-flex items-center rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-semibold text-white tabular-nums shadow-xs">
              {formatVND(fund.amount_per_person)}
            </span>
          </div>

          <div className="mt-3 flex items-center gap-3.5 sm:flex-col sm:items-stretch">
            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              className="group relative mx-auto w-28 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70 transition hover:border-emerald-300 sm:w-44"
              aria-label="Phóng to mã QR"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={fund.qr_image_url}
                alt={`Mã QR chuyển khoản ${fund.title}`}
                className="aspect-square w-full object-contain p-1.5 transition duration-200 group-hover:scale-[1.03]"
              />
              <span className="absolute right-1.5 bottom-1.5 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white/95 px-1.5 py-0.5 text-[10px] font-medium text-slate-800 shadow-xs">
                <Maximize2 className="h-2.5 w-2.5 text-emerald-600" />
                Phóng to
              </span>
            </button>

            <div className="min-w-0 flex-1 space-y-2 text-xs">
              <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/60 px-3 py-2">
                <div className="text-[11px] font-medium text-emerald-700">
                  Số tiền mỗi người
                </div>
                <div className="mt-0.5 text-base font-bold text-emerald-900 tabular-nums">
                  {formatVND(fund.amount_per_person)}
                </div>
              </div>

              {(fund.qr_recipient_name ||
                fund.qr_account_number ||
                fund.qr_bank_name) && (
                <div className="space-y-1 rounded-xl border border-slate-200/80 bg-white px-2.5 py-2 text-[11px]">
                  {fund.qr_recipient_name && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Người nhận</span>
                      <span className="truncate font-medium text-slate-900">
                        {fund.qr_recipient_name}
                      </span>
                    </div>
                  )}
                  {fund.qr_bank_name && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Ngân hàng</span>
                      <span className="truncate font-medium text-slate-900">
                        {fund.qr_bank_name}
                      </span>
                    </div>
                  )}
                  {fund.qr_account_number && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">STK</span>
                      <button
                        type="button"
                        onClick={handleCopyAccount}
                        className="inline-flex items-center gap-1 font-mono font-medium text-slate-900 hover:text-emerald-700 hover:underline"
                      >
                        <span>{fund.qr_account_number}</span>
                        {copiedAcc ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3 text-slate-400" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {fund.description && (
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-2.5 py-2 text-[11px] text-slate-700">
                  <span className="font-semibold text-slate-900">
                    Ghi chú CK:{" "}
                  </span>
                  {fund.description}
                </div>
              )}

              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setZoomOpen(true)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 transition hover:bg-slate-50 active:scale-[0.98]"
                >
                  <Maximize2 className="h-3.5 w-3.5 text-emerald-600" />
                  Xem lớn
                </button>
                <a
                  href={fund.qr_image_url}
                  download={`qr-${fund.slug}.png`}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 transition hover:bg-slate-50 active:scale-[0.98]"
                >
                  <Download className="h-3.5 w-3.5 text-slate-600" />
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
        title={`Mã QR — ${formatVND(fund.amount_per_person)}`}
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-3 text-center">
          <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={fund.qr_image_url}
              alt={`Mã QR chuyển khoản ${fund.title}`}
              className="mx-auto max-h-80 w-full object-contain"
            />
          </div>
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-600 px-3.5 py-1.5 text-sm font-semibold text-white tabular-nums shadow-xs">
            <span>Số tiền:</span>
            <span>{formatVND(fund.amount_per_person)}</span>
          </div>
          {fund.description && (
            <p className="text-xs text-slate-600">
              Nội dung / ghi chú:{" "}
              <span className="font-medium text-slate-900">
                {fund.description}
              </span>
            </p>
          )}
        </div>
      </ModalDialog>
    </>
  );
}
