import "server-only";
import { requireStaff } from "@/lib/auth/session";
import {
  loadReportData,
  parseReportFilters,
  ReportRequestError,
} from "@/lib/reports/data";
import { makePdf, makeXlsx, reportFilename } from "@/lib/reports/export";

const privateHeaders = {
  "Cache-Control": "private, no-store, max-age=0, must-revalidate",
  Pragma: "no-cache",
  "X-Content-Type-Options": "nosniff",
};

export async function exportReport(request: Request, format: "xlsx" | "pdf") {
  const { supabase } = await requireStaff();
  try {
    const filters = parseReportFilters(new URL(request.url).searchParams);
    const report = await loadReportData(supabase, filters);
    const filename = reportFilename(filters, format);
    const body = format === "xlsx" ? Buffer.from(makeXlsx(report)) : await makePdf(report);
    const responseBody = new ArrayBuffer(body.byteLength);
    new Uint8Array(responseBody).set(body);
    return new Response(responseBody, {
      headers: {
        ...privateHeaders,
        "Content-Type": format === "xlsx"
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          : "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    const status = error instanceof ReportRequestError ? error.status : 500;
    const message = status === 500
      ? "Unable to generate this report. Please try again."
      : error instanceof Error ? error.message : "The report request is invalid.";
    return Response.json({ error: message }, { status, headers: privateHeaders });
  }
}
