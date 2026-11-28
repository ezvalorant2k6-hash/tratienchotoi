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
  title: "tratienchotoi.vn — Thu quỹ nhóm gọn nhẹ, minh bạch",
  description:
    "Tạo link thu tiền nhóm/lớp kèm mã QR cố định số tiền, tự động đọc bill bằng AI, xếp danh sách A-Z theo tên và theo dõi tiến độ đóng quỹ.",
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
