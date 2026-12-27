import CaPackView from "@/components/ca-pack-view";
import { parseCaPackPeriod } from "@/lib/ca-pack-period";

export const instant = false;

export default async function CaPackPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const period = parseCaPackPeriod(await searchParams);
  return <CaPackView key={JSON.stringify(period)} section="overview" {...period} />;
}
