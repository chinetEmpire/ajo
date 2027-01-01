import { Suspense } from "react";
import { cacheLife, cacheTag, io } from "next/cache";
import { AccountActions, AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/session";
import { supabaseConfig } from "@/lib/supabase/config";

async function WorkspaceAccount() {
  "use cache: private";
  cacheLife({ stale: 300 });
  cacheTag("workspace");
  await io();
  const { profile } = await requireStaff();
  return <AccountActions role={profile.role} />;
}
export default function Layout({ children }: { children: React.ReactNode }) {
  if (!supabaseConfig()) return <AppShell preview>{children}</AppShell>;
  return <AppShell account={<Suspense fallback={<span className="role-pill" role="status">Loading account…</span>}><WorkspaceAccount /></Suspense>}>{children}</AppShell>;
}
