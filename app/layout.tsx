import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: "Exchange Announcements — 官方交易所公告",
  description: "聚合主流加密货币交易所的官方公告，并实时推送关键变化。",
  openGraph: {
    title: "Exchange Announcements — 官方交易所公告",
    description: "聚合主流加密货币交易所的官方公告，并实时推送关键变化。",
    images: [{ url: "/og.png", width: 1731, height: 909, alt: "Exchange Announcements" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Exchange Announcements — 官方交易所公告",
    description: "聚合主流加密货币交易所的官方公告，并实时推送关键变化。",
    images: ["/og.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
