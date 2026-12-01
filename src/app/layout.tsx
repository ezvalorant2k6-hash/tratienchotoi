import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { ThemeProvider } from "@/components/ThemeProvider";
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

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("tratien_theme");if(t==="light"){var r=document.documentElement;r.classList.remove("dark");r.classList.add("light");r.style.colorScheme="light";}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={`${inter.variable} dark`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-dvh bg-[#060B16] text-slate-100 antialiased selection:bg-sky-500 selection:text-slate-950 font-sans">
        <ThemeProvider>{children}</ThemeProvider>
        <Analytics />
      </body>
    </html>
  );
}
