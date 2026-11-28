"use client";

import Image from "next/image";
import { motion, useReducedMotion } from "framer-motion";

export function HeroAssistant() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <section
      aria-label="Giới thiệu trợ lý thu quỹ"
      className="relative mb-5 overflow-hidden rounded-2xl border border-emerald-200/75 bg-white/95 p-4 shadow-sm sm:p-5"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-12 -right-10 h-44 w-44 rounded-full bg-[radial-gradient(circle,rgba(16,185,129,0.16),transparent_70%)]"
      />

      <div className="relative flex items-center justify-between gap-4 sm:gap-6">
        <div className="min-w-0 space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50/90 px-3 py-1 text-xs font-medium text-emerald-800">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            <span>Để mình lo phần thu quỹ nhé 😎</span>
          </div>

          <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            Trợ lý thu quỹ nhóm{" "}
            <span className="bg-gradient-to-r from-emerald-600 to-teal-600 bg-clip-text text-transparent">
              của bạn.
            </span>
          </h1>

          <p className="text-sm leading-snug text-slate-600">
            Tạo link kèm QR và AI duyệt bill tự động — gọn nhẹ, lịch sự.
          </p>
        </div>

        <motion.div
          animate={
            prefersReducedMotion
              ? undefined
              : {
                  y: [0, -4, 0],
                }
          }
          transition={
            prefersReducedMotion
              ? undefined
              : {
                  duration: 3.6,
                  repeat: Infinity,
                  ease: "easeInOut",
                }
          }
          whileHover={
            prefersReducedMotion ? undefined : { scale: 1.05, rotate: 1.5 }
          }
          className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50/75 via-white to-teal-50/75 p-1.5 shadow-xs sm:h-28 sm:w-28"
        >
          <Image
            src="/mascot-chibi.png"
            alt="Trợ lý thu quỹ ảo tratienchotoi.vn"
            width={112}
            height={112}
            priority
            className="h-full w-full select-none object-contain mix-blend-multiply"
          />
        </motion.div>
      </div>
    </section>
  );
}
