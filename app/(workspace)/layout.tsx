import { Suspense } from "react";
import { WorkspaceLoading } from "@/components/workspace-loading";
import { io } from "next/cache";
import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/session";
import { supabaseConfig } from "@/lib/supabase/config";

async function Workspace({ children }: { children: React.ReactNode }) {
  if (!supabaseConfig()) return <AppShell preview>{children}</AppShell>;
  await io();
  const { profile } = await requireStaff();
  return <AppShell role={profile.role}>{children}</AppShell>;
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<WorkspaceLoading />}><Workspace>{children}</Workspace></Suspense>;
}
