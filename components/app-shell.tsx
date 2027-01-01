"use client";
import Link from "next/link";
import { Suspense } from "react";
import { InstallApp } from "@/components/install-app";
import { Brand } from "@/components/brand";
import { RefreshWorkspace } from "@/components/refresh-workspace";
import { usePathname } from "next/navigation";
import { House, UsersRound, Plus, CalendarDays, ChartNoAxesCombined, ShieldCheck, Settings, LogOut } from "lucide-react";
import { signOut } from "@/features/auth/actions";

const navigation = [
  { href: "/", label: "Home", icon: House },
  { href: "/members", label: "Members", icon: UsersRound },
  { href: "/record", label: "Record", icon: Plus },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/reports", label: "Reports", icon: ChartNoAxesCombined },
];
export function AccountActions({ role }: { role: string }) {
  return <><Link href="/settings" className="role-pill"><ShieldCheck size={18} />{role === "super_admin" ? "Super admin" : role === "viewer" ? "Viewer" : "Admin"}</Link><form action={signOut}><button className="icon-button" aria-label="Sign out"><LogOut size={20} /></button></form></>;
}
function NavigationLinks({ pathname }: { pathname: string }) {
  const isSelected = (href: string) => pathname === href || (href === "/members" && pathname.startsWith("/members/"));
  return <div className="nav-links">{navigation.map(({ href, label, icon: Icon }) => <Link href={href} prefetch={true} key={href} aria-current={isSelected(href) ? "page" : undefined} className={`nav-item ${isSelected(href) ? "selected" : ""} ${href === "/record" ? "record-nav" : ""}`}><span className="nav-icon"><Icon size={24} strokeWidth={1.8} /></span><span>{label}</span></Link>)}</div>;
}
function ActiveNavigation() {
  return <NavigationLinks pathname={usePathname()} />;
}
export function AppShell({ children, role, account, preview = false }: { children: React.ReactNode; role?: string; account?: React.ReactNode; preview?: boolean }) {
  return <>
    <a href="#main-content" className="skip-link">Skip to content</a>
    <header className="site-header"><div className="header-inner"><Brand /><div className="header-actions">
      {!preview && <RefreshWorkspace />}
      {preview ? <Link href="/login" className="role-pill"><ShieldCheck size={18} /> Staff sign in</Link> : account ?? <AccountActions role={role ?? "admin"} />}
    </div></div></header>
    <nav className="main-nav" aria-label="Primary navigation"><Suspense fallback={<NavigationLinks pathname="" />}><ActiveNavigation /></Suspense><div className="sidebar-foot"><span className="mini-label">A little every day.</span><p>A better tomorrow.</p><Link href="/cycles"><CalendarDays size={18} /> Manage cycles</Link><Link href="/settings"><Settings size={18} /> Workspace settings</Link></div></nav>
    <main id="main-content" className="main-content"><InstallApp />{children}</main>
  </>;
}
