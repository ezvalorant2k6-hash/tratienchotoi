import Image from "next/image";
import { CreateFundForm } from "@/components/CreateFundForm";
import { HeroAssistant } from "@/components/HeroAssistant";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#070D19] bg-dot-pattern relative">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,rgba(56,189,248,0.14),transparent_70%)]"
      />

      <header className="relative border-b border-[#1E2D4A] bg-[#0B1221]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <Image
              src="/mascot-cat.png"
              alt="tratienchotoi.vn"
              width={28}
              height={28}
              className="h-7 w-7 rounded-lg border border-sky-400/30 object-cover shadow-xs"
            />
            <span className="text-sm font-semibold tracking-tight text-slate-100">
              tratienchotoi.vn
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/25 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-300">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
            Trợ lý thu quỹ · Tức thì
          </span>
        </div>
      </header>

      <main className="relative mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
        <HeroAssistant />
        <CreateFundForm />
      </main>
    </div>
  );
}
