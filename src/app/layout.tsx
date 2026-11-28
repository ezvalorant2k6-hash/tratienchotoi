import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

const inter = Inter({
  subsets: ["latin", "vietnamese"],
  display: "swap",
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "tratienchotoi.vn — Trợ lý thu quỹ nhóm gọn nhẹ, lịch sự",
  description:
    "Trợ lý thu quỹ nhóm lịch sự: tạo link kèm mã QR cố định số tiền, AI tự động kiểm tra bill và tổng hợp danh sách minh bạch.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={inter.variable}>
      <body className="min-h-screen bg-[#F8FAFC] text-[#0F172A] antialiased selection:bg-emerald-600 selection:text-white font-sans">
        {children}
        <Analytics />
      </body>
    </html>
  );
}
