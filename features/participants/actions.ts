"use server";

import { revalidatePath, updateTag } from "next/cache";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { requireStaff } from "@/lib/auth/session";

const participantSchema = z.object({
  id: z.union([z.literal(""), z.uuid()]),
  full_name: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(1).max(40),
  email: z.string().trim().pipe(z.union([z.literal(""), z.email().max(254)])),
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

  const parsed = participantSchema.safeParse({
    ...Object.fromEntries(form),
    status: form.get("id") === "" ? "active" : form.get("status"),
  });
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    const messages: Record<string, string> = {
      full_name: "Enter a full name between 1 and 120 characters.",
      phone: "Enter a phone number between 1 and 40 characters.",
      email: "Enter a valid email address or leave it blank.",
      status: "Choose an active or inactive status.",
      id: "Reload the page and try saving this participant again.",
    };
    return { error: messages[String(field)] ?? "Check the participant details and try again.", success: "" };
  }

  const { id, ...values } = parsed.data;
  const participant = { ...values, email: values.email || null };
  const createParticipant = () => supabase.from("participants").insert({
    ...participant,
    participant_code: `PT-${randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase()}`,
  }).select("id").single();
  let result = id
    ? await supabase.from("participants").update(participant).eq("id", id).select("id").maybeSingle()
    : await createParticipant();

  // The database UNIQUE constraint arbitrates concurrent code collisions.
  for (let retry = 0; !id && result.error?.code === "23505" && retry < 2; retry++) {
    result = await createParticipant();
  }

  if (result.error) {
    if (result.error.code === "23505") {
      return { error: "Could not assign a unique participant code. Please try again.", success: "" };
    }
    return { error: "Could not save this participant. Check your access and try again.", success: "" };
  }
  if (!result.data) {
    return { error: "This participant no longer exists or cannot be changed.", success: "" };
  }

  updateTag("workspace");
  revalidatePath("/members");
  revalidatePath("/cycles");
  revalidatePath("/");
  if (id) revalidatePath(`/members/${id}`);
  return { error: "", success: id ? "Participant updated." : "Participant added." };
}
