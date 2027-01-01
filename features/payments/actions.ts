"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/lib/auth/session";
import { parseNairaToMinorUnits } from "@/lib/money";

const paymentSchema = z.object({
  obligation_id: z.uuid(),
  amount: z.string().max(20).regex(/^\d+(?:\.\d{1,2})?$/),
  payment_method: z.enum(["bank_transfer", "cash", "other"]),
  payment_reference: z.string().max(120),
  remarks: z.string().max(1000),
  received_at_local: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/),
  submission_key: z.uuid(),
});

function isValidLocalDateTime(value: string) {
  const [date, time] = value.split("T");
  const [year, month, day] = date.split("-").map(Number);
  const [hours, minutes, seconds = 0] = time.split(":").map(Number);
  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  return parsedDate.getUTCFullYear() === year &&
    parsedDate.getUTCMonth() === month - 1 &&
    parsedDate.getUTCDate() === day &&
    hours < 24 && minutes < 60 && seconds < 60;
}

export async function recordPayment(form: FormData) {
  const { supabase, profile } = await requireStaff();
  if (profile.role === "viewer") {
    return { error: "You do not have permission to record payments.", paymentId: "" };
  }
  const parsed = paymentSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success || !isValidLocalDateTime(parsed.data?.received_at_local ?? "")) {
    return { error: "Check the payment details and try again.", paymentId: "" };
  }
  const amountMinor = parseNairaToMinorUnits(parsed.data.amount);
  if (amountMinor === null) {
    return { error: "Enter a positive amount with at most two decimal places.", paymentId: "" };
  }

  const { data, error } = await supabase.rpc("record_payment", {
    p_target_obligation_id: parsed.data.obligation_id,
    p_payment_amount_minor: amountMinor,
    p_payment_method: parsed.data.payment_method,
    p_payment_reference: parsed.data.payment_reference.trim(),
    p_payment_remarks: parsed.data.remarks.trim(),
    p_received_at_local: parsed.data.received_at_local,
    p_submission_key: parsed.data.submission_key,
  });
  if (error) {
    if (error.code === "42501") {
      return { error: "You do not have permission to record payments.", paymentId: "" };
    }
    if (error.message.includes("remaining obligation balance")) {
      return { error: "That amount is more than the remaining balance. Refresh and check the obligation.", paymentId: "" };
    }
    if (error.message.includes("future")) {
      return { error: "The receipt time cannot be in the future.", paymentId: "" };
    }
    if (error.message.includes("Submission key")) {
      return { error: "This submission key was used for different payment details. Start a new payment.", paymentId: "" };
    }
    if (error.message.includes("not available")) {
      return { error: "This obligation is no longer available for payment.", paymentId: "" };
    }
    return { error: "The payment could not be recorded. Please retry with the same details.", paymentId: "" };
  }
  if (typeof data !== "string") {
    return { error: "The payment response was incomplete. Refresh and check the payment history.", paymentId: "" };
  }

  updateTag("workspace");
  revalidatePath("/record");
  revalidatePath("/");
  return { error: "", paymentId: data };
}

function sanitizedFileName(name: string) {
  return name.replace(/[\u0000-\u001f\u007f]/g, "").split(/[\\/]/).pop()?.slice(0, 255) || "receipt";
}

async function matchesFileSignature(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (file.type === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (file.type === "image/png") {
    return bytes.length === 8 &&
      bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  }
  if (file.type === "application/pdf") {
    return new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-";
  }
  return false;
}

export async function uploadPaymentProof(form: FormData) {
  const { supabase, profile } = await requireStaff();
  if (profile.role === "viewer") {
    return { error: "You do not have permission to upload receipt evidence.", proofId: "" };
  }
  const paymentId = z.uuid().safeParse(form.get("payment_id"));
  const uploadKey = z.uuid().safeParse(form.get("upload_key"));
  const file = form.get("proof");
  if (!paymentId.success || !uploadKey.success || !file || typeof file === "string") {
    return { error: "Select a valid receipt file.", proofId: "" };
  }
  if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
    return { error: "Receipt files must be between 1 byte and 10 MB.", proofId: "" };
  }
  if (!await matchesFileSignature(file)) {
    return { error: "Use a valid JPG, PNG or PDF receipt.", proofId: "" };
  }

  const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "pdf";
  const objectPath = `${paymentId.data}/${uploadKey.data}.${extension}`;
  const originalFileName = sanitizedFileName(file.name);
  const { data: existing, error: existingError } = await supabase.from("payment_proofs")
    .select("id, payment_id, original_file_name, mime_type, size_bytes, uploaded_by")
    .eq("storage_bucket", "payment-proofs")
    .eq("object_path", objectPath)
    .maybeSingle();
  if (existingError) {
    return { error: "Could not check whether this receipt was already attached.", proofId: "" };
  }
  if (existing) {
    if (existing.payment_id === paymentId.data &&
      existing.original_file_name === originalFileName &&
      existing.mime_type === file.type &&
      existing.size_bytes === file.size &&
      existing.uploaded_by === profile.id) {
      updateTag("workspace");
      revalidatePath("/record");
      return { error: "", proofId: existing.id };
    }
    return { error: "This upload key is already associated with different receipt details.", proofId: "" };
  }

  const { error: uploadError } = await supabase.storage.from("payment-proofs").upload(objectPath, file, {
    cacheControl: "60",
    contentType: file.type,
    upsert: true,
  });
  if (uploadError) {
    return { error: "Receipt upload failed. The payment is recorded; retry the receipt upload.", proofId: "" };
  }

  const { data: proofId, error: attachError } = await supabase.rpc("attach_payment_proof", {
    target_payment_id: paymentId.data,
    target_object_path: objectPath,
    original_file_name: originalFileName,
    content_type: file.type,
    content_size: file.size,
    upload_key: uploadKey.data,
  });
  if (attachError || typeof proofId !== "string") {
    const { data: attached, error: checkError } = await supabase.from("payment_proofs")
      .select("id, payment_id, original_file_name, mime_type, size_bytes, uploaded_by")
      .eq("storage_bucket", "payment-proofs")
      .eq("object_path", objectPath)
      .maybeSingle();
    if (checkError) {
      return { error: "Receipt could not be linked or safely cleaned up. Keep this page open and retry with the same file.", proofId: "" };
    }
    if (attached) {
      if (attached.payment_id === paymentId.data &&
        attached.original_file_name === originalFileName &&
        attached.mime_type === file.type &&
        attached.size_bytes === file.size &&
        attached.uploaded_by === profile.id) {
        updateTag("workspace");
        revalidatePath("/record");
        return { error: "", proofId: attached.id };
      }
      return { error: "This receipt path is already attached to different receipt details.", proofId: "" };
    }
    const { error: cleanupError } = await supabase.storage.from("payment-proofs").remove([objectPath]);
    if (cleanupError) {
      return { error: "Receipt uploaded but could not be linked or cleaned up. Keep this page open and retry.", proofId: "" };
    }
    return { error: "Receipt could not be linked to the payment. Retry the upload.", proofId: "" };
  }

  updateTag("workspace");
  revalidatePath("/record");
  return { error: "", proofId };
}

const reversalSchema = z.object({
  payment_id: z.uuid(),
  reason: z.string().trim().min(1).max(500),
  confirm: z.literal("true"),
});

export async function reversePayment(form: FormData) {
  const { supabase, profile } = await requireStaff();
  if (profile.role !== "super_admin") {
    return { error: "Only a super administrator can reverse a payment." };
  }
  const parsed = reversalSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Check the correction reason and confirm the full reversal." };

  const { error } = await supabase.rpc("reverse_payment", {
    target_payment_id: parsed.data.payment_id,
    reversal_reason: parsed.data.reason,
  });
  if (error) {
    if (error.code === "42501") return { error: "Only a super administrator can reverse a payment." };
    if (error.message.includes("approved")) return { error: "Only approved payments can be reversed." };
    if (error.message.includes("already reversed")) return { error: "Payment is already reversed. Refresh its history before retrying." };
    if (error.message.includes("not found")) return { error: "This payment no longer exists." };
    return { error: "The payment could not be reversed. Refresh and check its current status." };
  }
  updateTag("workspace");
  revalidatePath("/record");
  revalidatePath("/");
  return { error: "" };
}
