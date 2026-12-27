"use client";

import Link from "next/link";
import { ArrowRight, FlaskConical } from "lucide-react";
import { useDemo } from "@/components/demo-provider";
import { AccessDenied, Card } from "@/components/ui";
import { can, ROLE_LABELS } from "@/lib/permissions";

export default function CaPackComingSoon() {
  const { state } = useDemo();
  if (!can(state.role, "view:ca")) {
    return <div className="px-4 py-10"><AccessDenied role={ROLE_LABELS[state.role]} /></div>;
  }
  return (
    <div className="flex min-h-[min(70vh,720px)] items-center justify-center px-4 py-10">
      <Card className="ca-coming-soon w-full max-w-2xl p-7 text-center sm:p-10">
        <span className="ca-coming-soon-icon mx-auto grid size-14 place-items-center rounded-2xl">
          <FlaskConical className="size-7" aria-hidden />
        </span>
        <p className="ca-coming-soon-status mx-auto mt-5 inline-flex rounded-full px-3 py-1 text-xs font-bold">Under testing</p>
        <h1 className="mt-4 font-display text-2xl font-bold tracking-tight sm:text-3xl">CA Pack is coming soon</h1>
        <p className="mx-auto mt-3 max-w-lg text-sm leading-6">
          We’re testing the GST summaries, reconciliations, and CA handoff reports to make sure they’re ready for your business. Please check back soon.
        </p>
        <Link href="/dashboard" className="mt-7 inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#b9f06a] px-4 text-sm font-bold text-black transition hover:bg-[#d0f99a]">
          Back to dashboard <ArrowRight className="size-4" aria-hidden />
        </Link>
      </Card>
    </div>
  );
}
