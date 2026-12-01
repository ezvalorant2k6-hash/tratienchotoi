import Image from "next/image";
import { ShieldCheck } from "lucide-react";
import { CreateFundForm } from "@/components/CreateFundForm";
import { HeroAssistant } from "@/components/HeroAssistant";
import { AuthButton } from "@/components/AuthButton";
import { MyFundsPanel } from "@/components/MyFundsPanel";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function HomePage() {
  return (
    <div className="relative min-h-dvh bg-[#060B16] bg-dot-pattern">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,rgba(56,189,248,0.14),transparent_70%)]"
      />

      <header className="relative border-b border-slate-800/80 bg-[#091020]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <Image
              src="/mascot-cat.png"
              alt="tratienchotoi.vn"
              width={28}
              height={28}
              className="h-7 w-7 rounded-lg border border-sky-400/35 object-cover shadow-xs"
            />
            <span className="text-sm font-semibold tracking-tight text-slate-100">
              tratienchotoi.vn
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              <span>Nhanh gọn · Minh bạch</span>
            </span>
            <ThemeToggle />
            <AuthButton />
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-3xl px-4 py-5 sm:px-6 sm:py-7">
        <HeroAssistant />
        <MyFundsPanel />
        <CreateFundForm />
      </main>
    </div>
  );
}
