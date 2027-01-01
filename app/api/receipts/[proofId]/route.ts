import { z } from "zod";
import { requireStaff } from "@/lib/auth/session";

const privateHeaders = { "Cache-Control": "private, no-store" };

export async function GET(_request: Request, { params }: { params: Promise<{ proofId: string }> }) {
  const { supabase, profile } = await requireStaff();
  if (profile.role === "viewer") {
    return Response.json({ error: "You do not have permission to view receipts." }, { status: 403, headers: privateHeaders });
  }
  const proofId = z.uuid().safeParse((await params).proofId);
  if (!proofId.success) {
    return Response.json({ error: "Invalid receipt." }, { status: 400, headers: privateHeaders });
  }
  const { data: proof, error } = await supabase.from("payment_proofs")
    .select("object_path").eq("id", proofId.data).maybeSingle();
  if (error) {
    return Response.json({ error: "Unable to load the receipt. Please try again." }, { status: 503, headers: privateHeaders });
  }
  if (!proof) {
    return Response.json({ error: "Receipt not found." }, { status: 404, headers: privateHeaders });
  }
  const { data, error: signingError } = await supabase.storage.from("payment-proofs")
    .createSignedUrl(proof.object_path, 120);
  if (signingError || !data?.signedUrl) {
    return Response.json({ error: "Unable to open the receipt. Please try again." }, { status: 503, headers: privateHeaders });
  }
  return new Response(null, { status: 307, headers: { ...privateHeaders, Location: data.signedUrl } });
}
