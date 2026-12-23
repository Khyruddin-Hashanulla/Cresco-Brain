import { notFound } from "next/navigation";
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

export default async function SettingsSectionPage({ params }: PageProps<"/settings/[section]">) {
  const { section: requestedSection } = await params;
  const section = settingsSections.find((item) => item === requestedSection);
  if (!section) notFound();
  return <SettingsPageContent section={section} />;
}
