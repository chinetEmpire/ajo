"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

export function RefreshWorkspace() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <button
    type="button"
    className="icon-button"
    title="Refresh data, including changes made by other staff"
    aria-label={pending ? "Refreshing data" : "Refresh data"}
    aria-busy={pending}
    disabled={pending}
    onClick={() => startTransition(() => router.refresh())}
  ><RefreshCw size={20} /></button>;
}
