import type { Metadata, Viewport } from "next";
import { Cairo } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import "./globals.css";

const cairo = Cairo({
  variable: "--font-cairo",
  subsets: ["arabic", "latin"],
  weight: ["400", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "مذكّر — ملاحظات ومواعيد مع سيري",
  description:
    "مساعد عربي للملاحظات والمواعيد مع التذكير والإشعارات وعرض اليوم والتاريخ والوقت، وربطه بسيري عبر الاختصارات",
  applicationName: "مذكّر",
  appleWebApp: {
    capable: true,
    title: "مذكّر",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#0f1c24",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl">
      <body className={`${cairo.variable} antialiased`}>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
