import type { Metadata } from "next";
import { Cairo } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import { PatientProvider } from "@/components/PatientContext";
import "./globals.css";

const cairo = Cairo({
  variable: "--font-cairo",
  subsets: ["arabic", "latin"],
  weight: ["400", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "Glucose AI — منصة عائلية لمتابعة السكري",
  description:
    "متابعة السكر والوجبات والتحاليل والأنسولين مع مساعد عربي وملف مستقل لكل مصاب",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl">
      <body className={`${cairo.variable} antialiased`}>
        <PatientProvider>
          <AppShell>{children}</AppShell>
        </PatientProvider>
      </body>
    </html>
  );
}
