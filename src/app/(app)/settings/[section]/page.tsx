import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SettingsPageContent, type SettingsSection } from "../settings-page-content";

const settingsSections: SettingsSection[] = [
  "business-profile",
  "business-defaults",
  "marketplace-preferences",
  "account",
  "audit-history",
  "demo-controls",
];

export function generateStaticParams() {
  return settingsSections.map((section) => ({ section }));
}

export default function SettingsSectionPage({ params }: PageProps<"/settings/[section]">) {
  return (
    <Suspense fallback={<div className="space-y-4" aria-busy="true"><div className="h-8 w-48 rounded-lg bg-surface-container-low" /><div className="h-40 rounded-xl bg-surface-container-low" /></div>}>
      <SettingsSectionContent params={params} />
    </Suspense>
  );
}

async function SettingsSectionContent({ params }: Pick<PageProps<"/settings/[section]">, "params">) {
  const { section: requestedSection } = await params;
  const section = settingsSections.find((item) => item === requestedSection);
  if (!section) notFound();
  return <SettingsPageContent section={section} />;
}
