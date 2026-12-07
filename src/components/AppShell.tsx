"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ReminderWatcher } from "./ReminderWatcher";

const links = [
  { href: "/", label: "اليوم" },
  { href: "/notes", label: "ملاحظات" },
  { href: "/appointments", label: "مواعيد" },
  { href: "/siri", label: "سيري" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="shell">
      <ReminderWatcher />
      <header className="topbar">
        <div className="brand-mark">
          <div className="brand">مذكّر</div>
          <p className="brand-sub">ملاحظات ومواعيد وتذكير بالصوت</p>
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
                className={`nav-link${active ? " active" : ""}`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className="main">{children}</main>
      <footer className="footer">
        التوقيت الافتراضي: آسيا/دبي · الإشعارات تعمل أثناء فتح التطبيق · سيري عبر
        الاختصارات برمزك الشخصي
      </footer>
    </div>
  );
}
