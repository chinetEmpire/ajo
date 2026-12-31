import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { supabaseConfig } from "@/lib/supabase/config";

export type Role = "super_admin" | "admin" | "viewer";
// Deduplicate layout/page checks within a single render, never across users or requests.
export const requireStaff = cache(async function requireStaff() {
  if (!supabaseConfig()) redirect("/login");
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");
  const { data: profile, error: profileError } = await supabase.from("profiles").select("id, full_name, role, is_active").eq("id", user.id).single();
  if (profileError || !profile?.is_active) redirect("/access-denied");
  return { supabase, profile: profile as { id: string; full_name: string; role: Role; is_active: boolean } };
});
