"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { supabaseConfig } from "@/lib/supabase/config";
import { requireStaff } from "@/lib/auth/session";
import { revalidatePath, updateTag } from "next/cache";

export async function signIn(_previous: { error: string }, form: FormData) {
  if (!supabaseConfig()) return { error: "Connect Supabase to enable staff sign-in. See the setup guide in README.md." };
  const parsed = z.object({ email: z.email(), password: z.string().min(1).max(128) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Enter a valid email address and password." };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "Unable to sign in. Check your credentials or contact your administrator." };
  redirect("/");
}
export async function signOut() {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error("Could not sign out. Please try again.");
  redirect("/login");
}
export async function updateStaff(_previous: { error: string; success?: string }, form: FormData) {
  const { supabase, profile } = await requireStaff();
  if (profile.role !== "super_admin") return { error: "Only super administrators can manage staff." };
  const parsed = z.object({ id: z.uuid(), role: z.enum(["super_admin", "admin", "viewer"]), active: z.enum(["true", "false"]) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Select a valid staff member, role and access status." };
  const { error } = await supabase.rpc("set_staff_access", { target_id: parsed.data.id, new_role: parsed.data.role, active: parsed.data.active === "true" });
  if (error) return { error: "Unable to update access. You cannot change your own access or remove the last active super administrator." };
  updateTag("workspace");
  revalidatePath("/settings");
  return { error: "", success: "Staff access updated." };
}
