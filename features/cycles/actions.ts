"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/lib/auth/session";
import { parseNairaToMinorUnits } from "@/lib/money";

const cycleSchema = z.object({
  id: z.union([z.literal(""), z.uuid()]),
  name: z.string().trim().min(1).max(120),
  description: z.string().max(1000),
  amount: z.string().max(20).regex(/^\d+(?:\.\d{1,2})?$/, "Enter an amount with at most two decimal places."),
  frequency: z.enum(["daily", "weekly", "monthly"]),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  cutoff_local_time: z.string().regex(/^\d{2}:\d{2}(?::\d{2})?$/),
});

function isValidDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function isValidTime(value: string) {
  const [hours, minutes, seconds = 0] = value.split(":").map(Number);
  return hours < 24 && minutes < 60 && seconds < 60;
}

export async function saveCycle(
  _previous: { error: string; success: string },
  form: FormData,
) {
  const { supabase, profile } = await requireStaff();
  if (profile.role !== "super_admin") {
    return { error: "Only a super administrator can create or edit cycles.", success: "" };
  }

  const parsed = cycleSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success || !isValidDate(parsed.data?.start_date ?? "") ||
    !isValidDate(parsed.data?.end_date ?? "")) {
    return { error: "Check the cycle details and dates, then try again.", success: "" };
  }
  const amountMinor = parseNairaToMinorUnits(parsed.data.amount);
  if (amountMinor === null) {
    return { error: "Enter a positive amount within the supported range.", success: "" };
  }
  if (parsed.data.end_date < parsed.data.start_date) {
    return { error: "The end date must be on or after the start date.", success: "" };
  }
  const cutoff = parsed.data.cutoff_local_time.length === 5
    ? `${parsed.data.cutoff_local_time}:00`
    : parsed.data.cutoff_local_time;
  if (!isValidTime(cutoff)) {
    return { error: "Enter a valid local deadline time.", success: "" };
  }

  const { error } = await supabase.rpc("save_draft_contribution_cycle", {
    target_cycle_id: parsed.data.id || null,
    cycle_name: parsed.data.name,
    cycle_description: parsed.data.description,
    amount_minor: amountMinor,
    cycle_frequency: parsed.data.frequency,
    cycle_start_date: parsed.data.start_date,
    cycle_end_date: parsed.data.end_date,
    cycle_cutoff_local_time: cutoff,
  });
  if (error) {
    return { error: "Could not save this draft cycle. Check that the cycle is still a draft and try again.", success: "" };
  }

  updateTag("workspace");
  revalidatePath("/cycles");
  return { error: "", success: parsed.data.id ? "Draft cycle updated." : "Draft cycle created." };
}

const membershipSchema = z.object({
  cycle_id: z.uuid(),
  participant_id: z.uuid(),
});

export async function addCycleParticipant(
  _previous: { error: string; success: string },
  form: FormData,
) {
  const { supabase, profile } = await requireStaff();
  if (profile.role === "viewer") {
    return { error: "You do not have permission to manage cycle membership.", success: "" };
  }
  const parsed = membershipSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return { error: "Select a valid participant.", success: "" };
  }
  const { error } = await supabase.rpc("add_cycle_participant", {
    target_cycle_id: parsed.data.cycle_id,
    target_participant_id: parsed.data.participant_id,
  });
  if (error) {
    return { error: "Could not add that participant. Active cycles accept members only through the contribution start date, and only active participants can join.", success: "" };
  }
  updateTag("workspace");
  revalidatePath("/cycles");
  return { error: "", success: "Participant added to the cycle." };
}

export async function removeCycleParticipant(
  _previous: { error: string; success: string },
  form: FormData,
) {
  const { supabase, profile } = await requireStaff();
  if (profile.role === "viewer") {
    return { error: "You do not have permission to manage cycle membership.", success: "" };
  }
  const membershipId = z.uuid().safeParse(form.get("membership_id"));
  if (!membershipId.success) {
    return { error: "Select a valid membership.", success: "" };
  }
  const { error } = await supabase.rpc("remove_cycle_participant", {
    target_membership_id: membershipId.data,
  });
  if (error) {
    return { error: "Could not remove this participant. Membership is frozen once a cycle is activated.", success: "" };
  }
  updateTag("workspace");
  revalidatePath("/cycles");
  return { error: "", success: "Participant removed from the draft cycle." };
}

export async function activateCycle(
  _previous: { error: string; success: string },
  form: FormData,
) {
  const { supabase, profile } = await requireStaff();
  if (profile.role !== "super_admin") {
    return { error: "Only a super administrator can activate a cycle.", success: "" };
  }
  const cycleId = z.uuid().safeParse(form.get("cycle_id"));
  if (!cycleId.success) {
    return { error: "Select a valid cycle.", success: "" };
  }
  const { data, error } = await supabase.rpc("activate_contribution_cycle", {
    target_cycle_id: cycleId.data,
  });
  if (error) {
    return { error: "Could not activate this cycle. Confirm it has active participants and valid schedule details.", success: "" };
  }
  updateTag("workspace");
  revalidatePath("/cycles");
  return { error: "", success: `Cycle activated with ${data} obligations.` };
}
