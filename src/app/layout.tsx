import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { Toaster } from "sonner";
import "./globals.css";

const inter = Inter({
  subsets: ["latin", "vietnamese"],
  display: "swap",
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "tratienchotoi.vn — Trợ lý thu quỹ nhóm gọn nhẹ",
  description:
    "Tạo link thu quỹ nhóm kèm mã QR cố định số tiền và bảng tổng hợp tự động xếp A-Z theo tên — gọn nhẹ, lịch sự, minh bạch.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={`${inter.variable} dark`}>
      <body className="min-h-screen bg-[#070D19] text-slate-100 antialiased selection:bg-sky-500 selection:text-slate-950 font-sans">
        {children}
        <Toaster
          theme="dark"
          position="bottom-right"
          richColors
          closeButton
          toastOptions={{
            style: {
              background: "#0F172A",
              border: "1px solid #1E2D4A",
              color: "#F1F5F9",
            },
          }}
        />
        <Analytics />
      </body>
    </html>
  );
}
