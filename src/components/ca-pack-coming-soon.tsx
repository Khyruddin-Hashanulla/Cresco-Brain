import Link from "next/link";
import { ArrowRight, FlaskConical } from "lucide-react";
import { Card } from "@/components/ui";

export default function CaPackComingSoon() {
  return (
    <div className="flex min-h-[min(70vh,720px)] items-center justify-center px-4 py-10">
      <Card className="w-full max-w-2xl border-[#dce5ef] bg-white p-7 text-center shadow-[0_16px_48px_-32px_rgba(20,52,73,.28)] sm:p-10">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#e8f7f4] text-[#087c76]">
          <FlaskConical className="size-7" aria-hidden />
        </span>
        <p className="mx-auto mt-5 inline-flex rounded-full bg-[#fff3d8] px-3 py-1 text-xs font-bold text-[#85500b]">Under testing</p>
        <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-[#192b39] sm:text-3xl">CA Pack is coming soon</h1>
        <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-[#526578]">
          We’re testing the GST summaries, reconciliations, and CA handoff reports to make sure they’re ready for your business. Please check back soon.
        </p>
        <Link href="/dashboard" className="mt-7 inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#087c76] px-4 text-sm font-bold text-white transition hover:bg-[#066c67]">
          Back to dashboard <ArrowRight className="size-4" aria-hidden />
        </Link>
      </Card>
    </div>
  );
}
