"use client";

import Image from "next/image";
import { motion, useReducedMotion } from "framer-motion";
import { BorderBeam } from "@/components/magic/BorderBeam";

export function HeroAssistant() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <section
      aria-label="Giới thiệu trợ lý thu quỹ"
      className="relative mb-5 overflow-hidden rounded-2xl border border-[#1E2D4A] bg-[#0F172A]/90 p-4 shadow-lg shadow-black/25 backdrop-blur-sm sm:p-5"
    >
      <BorderBeam durationSec={8} />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-14 -right-10 h-48 w-48 rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.18),transparent_70%)]"
      />

      <div className="relative flex items-center justify-between gap-4 sm:gap-6">
        <div className="min-w-0 space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
            <span>Để mình canh quỹ cho nhé 🐾</span>
          </div>

          <h1 className="text-xl font-semibold tracking-tight text-slate-100 sm:text-2xl">
            Trợ lý thu quỹ nhóm{" "}
            <span className="bg-gradient-to-r from-sky-400 to-blue-400 bg-clip-text text-transparent">
              của bạn.
            </span>
          </h1>

          <p className="text-sm leading-snug text-slate-400">
            Gọn nhẹ, minh bạch, đối chiếu tự động.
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
          className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-sky-400/30 bg-[#0B1221] shadow-md shadow-sky-950/50 sm:h-28 sm:w-28"
        >
          <Image
            src="/mascot-cat.png"
            alt="Linh vật mèo chibi tratienchotoi.vn"
            width={112}
            height={112}
            priority
            className="h-full w-full select-none object-cover"
          />
        </motion.div>
      </div>
    </section>
  );
}
