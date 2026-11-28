import { CreateFundForm } from "@/components/CreateFundForm";
import { HeroAssistant } from "@/components/HeroAssistant";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] bg-dot-pattern relative">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.12),transparent_70%)]"
      />

      <header className="relative border-b border-slate-200/80 bg-white/85 backdrop-blur-sm">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 text-xs font-bold text-white shadow-xs">
              ₫
            </span>
            <span className="text-sm font-semibold tracking-tight text-slate-900">
              tratienchotoi.vn
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/90 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Trợ lý thu quỹ · AI duyệt bill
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
