"use client";

import { useParams } from "next/navigation";
import { SettingsPageContent, type SettingsSection } from "../settings-page-content";

const settingsSections: SettingsSection[] = [
  "business-profile",
  "business-defaults",
  "marketplace-preferences",
  "account",
  "audit-history",
  "demo-controls",
];

export default function SettingsSectionPage() {
  const params = useParams<{ section: string }>();
  const section = settingsSections.find((item) => item === params.section);
  if (!section) return <p className="rounded-xl border border-outline-variant bg-white p-5 text-sm text-on-surface-variant">Settings page not found.</p>;
  return <SettingsPageContent section={section} />;
}
