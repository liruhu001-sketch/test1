import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "纪律监督 App",
  description: "帮助你稳定执行纪律并管理能量值"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
