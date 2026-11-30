"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/", label: "الرئيسية" },
  { href: "/log", label: "تسجيل" },
  { href: "/devices", label: "أجهزة" },
  { href: "/meals", label: "وجبات" },
  { href: "/labs", label: "تحاليل" },
  { href: "/alerts", label: "تنبيهات" },
  { href: "/ai", label: "المساعد" },
  { href: "/family", label: "العائلة" },
  { href: "/kids", label: "أطفال" },
  { href: "/backup", label: "نسخ" },
  { href: "/deploy", label: "نشر" },
];

export function AppShell({
  children,
  brandLarge = false,
}: {
  children: React.ReactNode;
  brandLarge?: boolean;
}) {
  const pathname = usePathname();

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand-wrap">
          <Link href="/" className={brandLarge ? "brand brand-hero" : "brand"}>
            Glucose AI
          </Link>
          <p className="brand-sub">منصة عائلية لمتابعة السكري</p>
        </div>
        <nav className="nav" aria-label="التنقل الرئيسي">
          {links.map((link) => {
            const active =
              link.href === "/"
                ? pathname === "/"
                : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={active ? "nav-link active" : "nav-link"}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className="main">{children}</main>
      <footer className="footer">
        <p>
          Glucose AI V9.5 — تحليل محلي بالعربية. لا يغيّر الجرعات ولا يصف علاجاً.
          لا يغني عن تنبيهات الحساس الأصلية.
        </p>
      </footer>
    </div>
  );
}
