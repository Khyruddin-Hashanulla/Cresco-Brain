import { notFound } from "next/navigation";
import CaPackComingSoon from "@/components/ca-pack-coming-soon";

export const instant = false;

const sections = new Set([
  "gst-summary",
  "sales-documents",
  "purchase-gst",
  "reconciliation",
  "filing-review",
  "exports",
]);

export default async function CaPackSubPage({ params }: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!sections.has(section)) notFound();
  return <CaPackComingSoon />;
}
