"use client";

import Link from "next/link";
import { useDemo } from "@/components/demo-provider";
import { MeeshoSalesSummary } from "@/components/meesho-sales-summary";
import { AccessDenied, Card, CardHeader, secondaryButtonClass } from "@/components/ui";
import { ROLE_LABELS } from "@/lib/permissions";

export default function MarketplaceSummaryPage() {
  const { state } = useDemo();
  if (state.role !== "owner") return <AccessDenied role={ROLE_LABELS[state.role]} />;
  if (state.workspace.isDemo) return <Card>
    <CardHeader title="Marketplace Summary" description="Imported Meesho reports appear in a connected workspace." />
    <div className="p-5"><Link href="/imports" className={secondaryButtonClass}>Explore imports</Link></div>
  </Card>;
  return <MeeshoSalesSummary />;
}
