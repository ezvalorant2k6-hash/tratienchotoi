import { CreateFundForm } from "@/components/CreateFundForm";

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
            Thu quỹ nhóm · AI duyệt bill
          </span>
        </div>
      </header>

      <main className="relative mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="mb-6 space-y-2.5">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            Thu tiền nhóm gọn gàng,{" "}
            <span className="bg-gradient-to-r from-emerald-600 to-teal-600 bg-clip-text text-transparent">
              khỏi ngại đi nhắc từng người.
            </span>
          </h1>
          <p className="text-sm leading-relaxed text-slate-600">
            Tạo một đường link chung kèm mã QR cố định số tiền. Mọi người chuyển xong tự gửi ảnh bill để AI kiểm tra, bảng tổng hợp tự động xếp A–Z theo tên để đến hạn chụp màn hình gửi thẳng vào nhóm.
          </p>
        </div>

        <CreateFundForm />
      </main>
    </div>
  );
}
