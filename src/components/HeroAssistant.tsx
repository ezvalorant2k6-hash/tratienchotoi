"use client";

import Image from "next/image";
import { motion, useReducedMotion } from "framer-motion";
import { Sparkles } from "lucide-react";
import { BorderBeam } from "@/components/magic/BorderBeam";

export function HeroAssistant() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <section
      aria-label="Giới thiệu trợ lý thu quỹ"
      className="relative mb-4 overflow-hidden rounded-2xl border border-slate-700/60 bg-[#0F172A]/95 p-4 shadow-xl shadow-black/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-sm sm:p-5"
    >
      <BorderBeam durationSec={8} />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-12 -right-10 h-44 w-44 rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.18),transparent_70%)]"
      />

      <div className="relative flex items-center justify-between gap-4 sm:gap-6">
        <div className="min-w-0 space-y-1.5">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-300">
            <Sparkles className="h-3 w-3 text-sky-400" />
            <span>Trợ lý thu tiền tự động</span>
          </div>

          <h1 className="text-lg font-semibold tracking-tight text-slate-50 sm:text-2xl">
            Thu tiền gọn gàng,{" "}
            <span className="hero-accent-gradient bg-gradient-to-r from-sky-400 to-emerald-400 bg-clip-text text-transparent">
              rõ ràng từng khoản.
            </span>
          </h1>

          <p className="text-xs leading-relaxed text-slate-400 sm:text-sm">
            Chia đều theo đầu người hoặc theo dõi thu hồi vốn linh hoạt.
          </p>
        </div>

        <motion.div
          animate={prefersReducedMotion ? undefined : { y: [0, -3, 0] }}
          transition={
            prefersReducedMotion
              ? undefined
              : { duration: 3.6, repeat: Infinity, ease: "easeInOut" }
          }
          className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-sky-400/35 bg-[#091020] shadow-md shadow-sky-950/50 sm:h-24 sm:w-24"
        >
          <Image
            src="/mascot-cat.png"
            alt="Linh vật mèo chibi tratienchotoi.vn"
            width={96}
            height={96}
            priority
            className="h-full w-full select-none object-cover"
          />
        </motion.div>
      </div>
    </section>
  );
}
