import { exportReport } from "@/lib/reports/route";

export async function GET(request: Request) {
  return exportReport(request, "xlsx");
}
