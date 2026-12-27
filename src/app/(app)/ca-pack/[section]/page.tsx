import { notFound } from "next/navigation";
import CaPackView from "@/components/ca-pack-view";
import { isCaPackSection, parseCaPackPeriod } from "@/lib/ca-pack-period";

export const instant = false;

export default async function CaPackSubPage({ params, searchParams }: {
  params: Promise<{ section: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { section } = await params;
  if (!isCaPackSection(section) || section === "overview") notFound();
  const period = parseCaPackPeriod(await searchParams);
  return <CaPackView key={JSON.stringify([section, period])} section={section} {...period} />;
}
