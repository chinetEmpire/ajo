import { Suspense } from "react";
import { HomeDashboard } from "@/features/dashboard/home";
import { requireStaff } from "@/lib/auth/session";
import { getLagosDate, shiftIsoDate } from "@/lib/dates";
import { supabaseConfig } from "@/lib/supabase/config";
import { cacheLife, cacheTag, io } from "next/cache";

type SearchParams = Promise<{ cycle?: string }>;

async function LiveHome({ searchParams }: { searchParams: SearchParams }) {
  "use cache: private";
  cacheLife({ stale: 300 });
  cacheTag("workspace");
  await io();
  const { supabase } = await requireStaff();
  const [{ data: cycleData, error: cycleError }, { count: participantCount, error: participantError }] = await Promise.all([
    supabase.from("cycle_monitoring")
      .select("cycle_id, cycle_name, frequency, start_date, end_date, contribution_amount_minor, participant_count, expected_total_minor, net_collected_minor, remaining_minor, overdue_minor, today_expected_minor, today_net_received_minor, today_paid_count, today_partial_count, today_unpaid_count")
      .order("start_date", { ascending: false }),
    supabase.from("participants").select("id", { count: "exact", head: true }),
  ]);
  if (cycleError || participantError) throw new Error("Unable to load dashboard metrics.");

  const cycles = cycleData ?? [];
  const params = await searchParams;
  const selectedCycle = cycles.find(cycle => cycle.cycle_id === params.cycle) ?? cycles[0];
  if (!selectedCycle) {
    return <HomeDashboard preview={false} today={getLagosDate()} cycles={[]} selectedCycleId="" registeredParticipants={participantCount ?? 0} recentPayments={[]} trend={[]} outstanding={[]} />;
  }

  const today = getLagosDate();
  const firstDay = shiftIsoDate(today, -6);
  const [{ data: payments, error: paymentsError }, { data: trend, error: trendError }, { data: outstanding, error: outstandingError }] = await Promise.all([
    supabase.from("payment_history")
      .select("id, participant_name, amount_minor, received_at, is_reversed")
      .eq("cycle_id", selectedCycle.cycle_id)
      .order("recorded_at", { ascending: false })
      .limit(5),
    supabase.from("cycle_daily_collections")
      .select("activity_date, net_amount_minor")
      .eq("cycle_id", selectedCycle.cycle_id)
      .gte("activity_date", firstDay)
      .lte("activity_date", today)
      .order("activity_date"),
    supabase.from("participant_cycle_monitoring")
      .select("participant_id, participant_name, participant_code, overdue_minor")
      .eq("cycle_id", selectedCycle.cycle_id)
      .gt("overdue_minor", 0)
      .order("overdue_minor", { ascending: false })
      .limit(5),
  ]);
  if (paymentsError || trendError || outstandingError) throw new Error("Unable to load dashboard activity.");

  const trendByDate = new Map((trend ?? []).map(point => [point.activity_date, point.net_amount_minor]));
  const trendPoints = Array.from({ length: 7 }, (_, index) => {
    const activityDate = shiftIsoDate(firstDay, index);
    return { activity_date: activityDate, net_amount_minor: trendByDate.get(activityDate) ?? "0" };
  });

  return <HomeDashboard
    preview={false}
    today={today}
    cycles={cycles}
    selectedCycleId={selectedCycle.cycle_id}
    registeredParticipants={participantCount ?? 0}
    recentPayments={payments ?? []}
    trend={trendPoints}
    outstanding={outstanding ?? []}
  />;
}

export default function Home({ searchParams }: { searchParams: SearchParams }) {
  if (!supabaseConfig()) {
    return <HomeDashboard preview today="" cycles={[]} selectedCycleId="" registeredParticipants={0} recentPayments={[]} trend={[]} outstanding={[]} />;
  }
  return <Suspense fallback={<section className="panel loading-panel" role="status">Loading contribution overview…</section>}><LiveHome searchParams={searchParams} /></Suspense>;
}
