"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/lib/auth/session";

const participantSchema = z.object({
  id: z.union([z.literal(""), z.uuid()]),
  participant_code: z.string().trim().min(1).max(40),
  full_name: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(1).max(40),
  email: z.union([z.literal(""), z.email().max(254)]),
  status: z.enum(["active", "inactive"]),
});

export async function saveParticipant(
  _previous: { error: string; success: string },
  form: FormData,
) {
  const { supabase, profile } = await requireStaff();
  if (profile.role === "viewer") {
    return { error: "You do not have permission to manage participants.", success: "" };
  }

  const parsed = participantSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return { error: "Check the participant details and try again.", success: "" };
  }

  const { id, ...values } = parsed.data;
  const participant = { ...values, email: values.email || null };
  const result = id
    ? await supabase.from("participants").update(participant).eq("id", id).select("id").maybeSingle()
    : await supabase.from("participants").insert(participant).select("id").single();

  if (result.error) {
    if (result.error.code === "23505") {
      return { error: "That participant code is already in use.", success: "" };
    }
    return { error: "Could not save this participant. Check your access and try again.", success: "" };
  }
  if (!result.data) {
    return { error: "This participant no longer exists or cannot be changed.", success: "" };
  }

  revalidatePath("/members");
  revalidatePath("/cycles");
  return { error: "", success: id ? "Participant updated." : "Participant added." };
}
