"use client";
import Link from "next/link";
import { InstallApp } from "@/components/install-app";
import { usePathname } from "next/navigation";
import { House, UsersRound, Plus, CalendarDays, ChartNoAxesCombined, Layers, ShieldCheck, Settings, LogOut } from "lucide-react";
import { signOut } from "@/features/auth/actions";

const navigation = [
  { href: "/", label: "Home", icon: House },
  { href: "/members", label: "Members", icon: UsersRound },
  { href: "/record", label: "Record", icon: Plus },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/reports", label: "Reports", icon: ChartNoAxesCombined },
];
export function Brand() {
  return <Link href="/" className="brand" aria-label="Tallyday home"><span className="brand-mark"><Layers size={27} strokeWidth={1.8} /></span><span>tallyday</span></Link>;
}
export function AppShell({ children, role, preview = false }: { children: React.ReactNode; role?: string; preview?: boolean }) {
  const pathname = usePathname();
  const isSelected = (href: string) => pathname === href || (href === "/members" && pathname.startsWith("/members/"));
  return <>
    <a href="#main-content" className="skip-link">Skip to content</a>
    <header className="site-header"><div className="header-inner"><Brand /><div className="header-actions">
      {preview ? <Link href="/login" className="role-pill"><ShieldCheck size={18} /> Staff sign in</Link> : <><Link href="/settings" className="role-pill"><ShieldCheck size={18} />{role === "super_admin" ? "Super admin" : role === "viewer" ? "Viewer" : "Admin"}</Link><form action={signOut}><button className="icon-button" aria-label="Sign out"><LogOut size={20} /></button></form></>}
    </div></div></header>
    <nav className="main-nav" aria-label="Primary navigation"><div className="nav-links">{navigation.map(({ href, label, icon: Icon }) => <Link href={href} key={href} aria-current={isSelected(href) ? "page" : undefined} className={`nav-item ${isSelected(href) ? "selected" : ""} ${href === "/record" ? "record-nav" : ""}`}><span className="nav-icon"><Icon size={24} strokeWidth={1.8} /></span><span>{label}</span></Link>)}</div><div className="sidebar-foot"><span className="mini-label">A little every day.</span><p>A better tomorrow.</p><Link href="/cycles"><CalendarDays size={18} /> Manage cycles</Link><Link href="/settings"><Settings size={18} /> Workspace settings</Link></div></nav>
    <main id="main-content" className="main-content"><InstallApp />{children}</main>
  </>;
}
