"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Crown,
  Download,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Store,
  Upload,
  UserRoundCheck,
} from "lucide-react";
import { useDemo } from "@/components/demo-provider";
import {
  AccessDenied,
  Badge,
  Card,
  CardHeader,
  Input,
  Label,
  PageHeader,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/ui";
import { formatDate, formatINR } from "@/lib/accounting";
import { todayLocalDate } from "@/lib/returns";
import { can, ROLE_DESCRIPTIONS, ROLE_LABELS } from "@/lib/permissions";
import { SELLING_PLATFORMS } from "@/lib/types";
import type { PricingDefaults, Role, SellingPlatform } from "@/lib/types";

type PricingDefaultsForm = {
  platform: SellingPlatform;
  commissions: Record<SellingPlatform, string>;
  gstPercent: string;
  returnLossPercent: string;
  returnChargePerProduct: string;
  deliveryHomeToHub: string;
  transportCost: string;
  packagingCost: string;
  adsCost: string;
  targetProfitPercent: string;
  openingCash: string;
  minStock: string;
};

const baseCommissions = Object.fromEntries(
  SELLING_PLATFORMS.map((platform) => [platform, platform === "Amazon" || platform === "Flipkart" ? "5" : "0"]),
) as Record<SellingPlatform, string>;

function pricingFormFrom(defaults?: PricingDefaults, profilePlatform?: SellingPlatform): PricingDefaultsForm {
  const commissions = { ...baseCommissions, ...defaults?.commissions };
  return {
    platform: defaults?.platform ?? profilePlatform ?? "Meesho",
    commissions: Object.fromEntries(SELLING_PLATFORMS.map((platform) => [platform, String(commissions[platform] ?? 0)])) as Record<SellingPlatform, string>,
    gstPercent: defaults?.gstPercent == null ? "" : String(defaults.gstPercent),
    returnLossPercent: defaults?.returnLossPercent == null ? "" : String(defaults.returnLossPercent),
    returnChargePerProduct: defaults?.returnChargePerProduct == null ? "" : String(defaults.returnChargePerProduct),
    deliveryHomeToHub: defaults?.deliveryHomeToHub == null ? "" : String(defaults.deliveryHomeToHub),
    transportCost: defaults?.transportCost == null ? "" : String(defaults.transportCost),
    packagingCost: defaults?.packagingCost == null ? "" : String(defaults.packagingCost),
    adsCost: defaults?.adsCost == null ? "" : String(defaults.adsCost),
    targetProfitPercent: defaults?.targetProfitPercent == null ? "" : String(defaults.targetProfitPercent),
    openingCash: defaults?.openingCash == null ? "" : String(defaults.openingCash),
    minStock: defaults?.minStock == null ? "" : String(defaults.minStock),
  };
}

function optionalNumber(value: string) {
  return value.trim() === "" ? null : Number(value);
}

export type SettingsSection = "business-profile" | "business-defaults" | "marketplace-preferences" | "account" | "audit-history" | "demo-controls";

const SETTINGS_SECTIONS: { id: SettingsSection; label: string; description: string }[] = [
  { id: "business-profile", label: "Business Profile", description: "Business names, GSTIN, state and books details." },
  { id: "business-defaults", label: "Business Defaults", description: "Delivery, payout, costs and calculator defaults." },
  { id: "marketplace-preferences", label: "Marketplace Preferences", description: "Selling platform, GST and marketplace commissions." },
  { id: "account", label: "Account", description: "Subscription status and role information." },
  { id: "audit-history", label: "Audit History", description: "A record of workspace changes and actions." },
  { id: "demo-controls", label: "Demo controls", description: "Back up, restore or reset the sample workspace." },
];

export default function SettingsPage() {
  return <SettingsPageContent />;
}

export function SettingsPageContent({ section }: { section?: SettingsSection }) {
  const { state, setRole, resetDemo, setCapital, getArchive, restoreState, recordExpense, updatePricingDefaults, updateDeliveryDefaults } = useDemo();
  const [notice, setNotice] = useState("");
  const [pricingForm, setPricingForm] = useState(() => pricingFormFrom(state.workspace.settings?.pricing_defaults, state.workspace.sellingPlatform));
  const [pricingWorkspaceId, setPricingWorkspaceId] = useState(state.workspace.id);
  const [capitalValue, setCapitalValue] = useState("");
  const [capitalNote, setCapitalNote] = useState("");
  const [expenseType, setExpenseType] = useState("");
  const [expenseDesc, setExpenseDesc] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expensePayment, setExpensePayment] = useState("Cash");
  const archiveInput = useRef<HTMLInputElement>(null);

  if (pricingWorkspaceId !== state.workspace.id) {
    setPricingWorkspaceId(state.workspace.id);
    setPricingForm(pricingFormFrom(state.workspace.settings?.pricing_defaults, state.workspace.sellingPlatform));
  }

  if (!can(state.role, "view:settings")) {
    return <AccessDenied role={ROLE_LABELS[state.role]} />;
  }

  const canManage = can(state.role, "manage:settings");
  const showDefaults = section === "business-defaults";
  const showMarketplace = section === "marketplace-preferences";
  const pageTitle = section ? SETTINGS_SECTIONS.find((item) => item.id === section)?.label ?? "Workspace settings" : "Workspace settings";
  const savePricingDefaults = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const percentageFields = [pricingForm.gstPercent, pricingForm.returnLossPercent, pricingForm.targetProfitPercent, ...SELLING_PLATFORMS.map((platform) => pricingForm.commissions[platform])];
    const amountFields = [pricingForm.returnChargePerProduct, pricingForm.deliveryHomeToHub, pricingForm.transportCost, pricingForm.packagingCost, pricingForm.adsCost, pricingForm.openingCash, pricingForm.minStock];
    if (percentageFields.some((value) => value.trim() !== "" && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 100)) || amountFields.some((value) => value.trim() !== "" && (!Number.isFinite(Number(value)) || Number(value) < 0))) {
      setNotice("Enter percentages from 0 to 100 and non-negative cost amounts.");
      return;
    }
    const defaults: PricingDefaults = {
      platform: pricingForm.platform,
      commissions: Object.fromEntries(SELLING_PLATFORMS.map((platform) => [platform, Number(pricingForm.commissions[platform]) || 0])) as Record<SellingPlatform, number>,
      gstPercent: optionalNumber(pricingForm.gstPercent),
      returnLossPercent: optionalNumber(pricingForm.returnLossPercent),
      returnChargePerProduct: optionalNumber(pricingForm.returnChargePerProduct),
      deliveryHomeToHub: optionalNumber(pricingForm.deliveryHomeToHub),
      transportCost: optionalNumber(pricingForm.transportCost),
      packagingCost: optionalNumber(pricingForm.packagingCost),
      adsCost: optionalNumber(pricingForm.adsCost),
      targetProfitPercent: optionalNumber(pricingForm.targetProfitPercent),
      openingCash: optionalNumber(pricingForm.openingCash),
      minStock: optionalNumber(pricingForm.minStock),
    };
    if (updatePricingDefaults(defaults)) setNotice("Default configuration saved. The calculator and new products will use these defaults.");
    else setNotice("Only the workspace Owner can update pricing defaults.");
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Workspace controls"
        title={pageTitle}
        description={section ? SETTINGS_SECTIONS.find((item) => item.id === section)?.description ?? "Manage your workspace settings." : "Configure your business profile, accounting defaults, marketplace preferences and account details."}
        actions={state.workspace.isDemo ? (
          <Badge tone="warning">Demo workspace</Badge>
        ) : null}
      />

      {notice ? (
        <div className="rounded-xl border border-success-container bg-success-container px-4 py-3 text-[12px] leading-5 text-on-success-container" role="status">
          {notice}
        </div>
      ) : null}

      <div className="settings-workspace">
        {section ? <Link className="settings-back-link" href="/settings">← All settings</Link> : null}
        <main className={`settings-workspace-content ${section === "audit-history" ? "settings-audit-fullscreen" : ""}`}>

          {!section ? <Card>
            <CardHeader title="Settings pages" description="Choose a section to view or update its settings." />
            <div className="settings-overview-list">
              {SETTINGS_SECTIONS.filter((item) => item.id !== "demo-controls" || state.workspace.isDemo).map((item) => (
                <Link key={item.id} className="settings-overview-row" href={`/settings/${item.id}`}>
                  <span><strong>{item.label}</strong><small>{item.description}</small></span><b aria-hidden>→</b>
                </Link>
              ))}
            </div>
          </Card> : null}

          {showDefaults ? <div id="business-defaults" className="scroll-mt-6">
            <DeliveryDefaults key={state.workspace.id} settings={state.workspace.settings} canManage={canManage} onSave={updateDeliveryDefaults} />
          </div> : null}

          {showDefaults || showMarketplace ? <div id="default-configuration" className="scroll-mt-6">
            <Card>
              <CardHeader
                title={showMarketplace && !showDefaults ? "Marketplace preferences" : "Default configuration"}
                description={showMarketplace && !showDefaults ? "Choose the main selling channel and its tax and commission assumptions." : "Pricing rates and costs fill blank calculator inputs. The minimum stock default pre-fills new products and can be changed per product."}
                action={<Badge tone="primary" className="settings-info-tag">Product pricing</Badge>}
              />
              <form onSubmit={savePricingDefaults} className="space-y-6 p-5">
                {showMarketplace ? <><div id="marketplace-preferences" className="grid scroll-mt-6 gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="default-platform">Main selling platform</Label>
                    <select id="default-platform" className="mt-1 h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm" value={pricingForm.platform} disabled={!canManage} onChange={(event) => setPricingForm({ ...pricingForm, platform: event.target.value as SellingPlatform })}>
                      {SELLING_PLATFORMS.map((platform) => <option key={platform} value={platform}>{platform}</option>)}
                    </select>
                    <p className="mt-1 text-[11px] text-on-surface-variant">Initially selected from your business profile.</p>
                  </div>
                  <div>
                    <Label htmlFor="default-gst">GST rate (%)</Label>
                    <Input id="default-gst" type="number" min="0" max="100" step="0.01" placeholder="Enter your usual GST rate" value={pricingForm.gstPercent} disabled={!canManage} onChange={(event) => setPricingForm({ ...pricingForm, gstPercent: event.target.value })} />
                  </div>
                </div>

                  <div>
                    <div className="mb-3"><h3 className="text-sm font-bold text-on-surface">Platform commission</h3><p className="mt-1 text-xs text-on-surface-variant">Amazon and Flipkart start at 5%; other platforms start at 0%. Adjust these to match your actual plan.</p></div>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {SELLING_PLATFORMS.map((platform) => <div key={platform}><Label htmlFor={`commission-${platform}`}>{platform} commission (%)</Label><Input id={`commission-${platform}`} type="number" min="0" max="100" step="0.01" value={pricingForm.commissions[platform]} disabled={!canManage} onChange={(event) => setPricingForm({ ...pricingForm, commissions: { ...pricingForm.commissions, [platform]: event.target.value } })} /></div>)}
                    </div>
                  </div>
                </> : null}

                {showDefaults ? <div>
                  <h3 className="mb-3 text-sm font-bold text-on-surface">Costs and targets</h3>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <div><Label htmlFor="default-return-loss">Expected return rate (%)</Label><Input id="default-return-loss" type="number" min="0" max="100" step="0.01" placeholder="For example, 20 returned orders per 100" value={pricingForm.returnLossPercent} disabled={!canManage} onChange={(event) => setPricingForm({ ...pricingForm, returnLossPercent: event.target.value })} /></div>
                    <div><Label htmlFor="default-return-charge">Return charge per return (₹)</Label><Input id="default-return-charge" type="number" min="0" step="0.01" placeholder="Enter the fee for one returned order" value={pricingForm.returnChargePerProduct} disabled={!canManage} onChange={(event) => setPricingForm({ ...pricingForm, returnChargePerProduct: event.target.value })} /></div>
                    <div><Label htmlFor="default-delivery">Delivery boy: home to hub (₹)</Label><Input id="default-delivery" type="number" min="0" step="0.01" placeholder="Enter delivery cost per product" value={pricingForm.deliveryHomeToHub} disabled={!canManage} onChange={(event) => setPricingForm({ ...pricingForm, deliveryHomeToHub: event.target.value })} /></div>
                    <div><Label htmlFor="default-transport">Transport cost (₹)</Label><Input id="default-transport" type="number" min="0" step="0.01" placeholder="Enter transport cost per product" value={pricingForm.transportCost} disabled={!canManage} onChange={(event) => setPricingForm({ ...pricingForm, transportCost: event.target.value })} /></div>
                    <div><Label htmlFor="default-packaging">Packaging cost (₹)</Label><Input id="default-packaging" type="number" min="0" step="0.01" placeholder="Enter packaging cost per product" value={pricingForm.packagingCost} disabled={!canManage} onChange={(event) => setPricingForm({ ...pricingForm, packagingCost: event.target.value })} /></div>
                    <div><Label htmlFor="default-ads-cost">Ads cost per unit (₹)</Label><Input id="default-ads-cost" type="number" min="0" step="0.01" placeholder="Enter average ads cost per unit" value={pricingForm.adsCost} disabled={!canManage} onChange={(event) => setPricingForm({ ...pricingForm, adsCost: event.target.value })} /></div>
                    <div><Label htmlFor="default-profit">Target profit (%)</Label><Input id="default-profit" type="number" min="0" max="100" step="0.01" placeholder="Enter target profit percentage" value={pricingForm.targetProfitPercent} disabled={!canManage} onChange={(event) => setPricingForm({ ...pricingForm, targetProfitPercent: event.target.value })} /></div>
                    <div><Label htmlFor="default-opening-cash">Opening cash (₹)</Label><Input id="default-opening-cash" type="number" min="0" step="0.01" placeholder="Enter opening cash" value={pricingForm.openingCash} disabled={!canManage} onChange={(event) => setPricingForm({ ...pricingForm, openingCash: event.target.value })} /></div>
                    <div><Label htmlFor="default-min-stock">Default minimum stock (units)</Label><Input id="default-min-stock" type="number" min="0" step="1" placeholder="For example, 5 units" value={pricingForm.minStock} disabled={!canManage} onChange={(event) => setPricingForm({ ...pricingForm, minStock: event.target.value })} /><p className="mt-1 text-[11px] text-on-surface-variant">Pre-filled when you add a product. You can still adjust it for individual products.</p></div>
                  </div>
                  <p className="mt-2 text-[11px] leading-4 text-on-surface-variant">Opening cash is saved as a business reference. It does not change the workspace owner-capital value or accounting records.</p>
                </div> : null}
                {canManage ? <div className="flex justify-end border-t border-outline-variant pt-4"><button type="submit" className={primaryButtonClass}>Save default configuration</button></div> : <p className="border-t border-outline-variant pt-4 text-xs text-on-surface-variant">Only the Owner can change pricing defaults.</p>}
              </form>
            </Card>
          </div> : null}

      {section === "business-profile" || section === "account" ? <section className="settings-card-stack">
        {section === "business-profile" ? <div id="business-profile" className="scroll-mt-6">
              <Card>
                <CardHeader
                  title="Business profile"
                  description={state.workspace.isDemo ? "Confirmed identity for the Q3 pack. Read-only in the demo." : "Business identity stored in your Supabase workspace."}
                  action={<Badge tone="primary" className="settings-info-tag">GSTIN captured</Badge>}
                />
                <div className="grid gap-4 p-5 sm:grid-cols-2">
                  <Field label="Trade name" value={state.workspace.tradeName} />
                  <Field label="Legal name" value={state.workspace.legalName} />
                  <Field label="GSTIN" value={state.workspace.gstin} mono />
                  <Field label="State / code" value={`${state.workspace.state} · ${state.workspace.stateCode}`} />
                  <Field label="Books start" value={formatDate(state.workspace.periodStart)} />
                  <Field label="Owner capital" value={formatINR(state.workspace.capital)} />
                  <Field label="Plan status" value="Subscriptions — Coming Soon" />
                  <Field label="Platform support" value="Contact your Cresco administrator" />
                </div>
                {state.workspace.isDemo ? <div className="border-t border-outline-variant px-5 py-3">
                  {state.workspace.capital !== 13000 ? <div className="flex items-start gap-2 rounded-lg bg-warning-container px-3 py-2 text-[11px] leading-4 text-on-warning-container">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    Capital is {formatINR(state.workspace.capital)} here, but the workbook shows
                    ₹13,000 opening cash. Reconcile before importing real books.
                  </div> : null}
                  {canManage ? (
                    <form
                      className="mt-3 space-y-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const amount =
                          capitalValue.trim() === ""
                            ? state.workspace.capital
                            : Number(capitalValue);
                        if (!Number.isFinite(amount) || amount < 0) {
                          setNotice("Enter a valid non-negative capital amount.");
                          return;
                        }
                        setCapital(amount, capitalNote);
                        setNotice(`Owner capital reconciled to ${formatINR(amount)}.`);
                        setCapitalValue("");
                        setCapitalNote("");
                      }}
                    >
                      <div className="flex flex-wrap items-end gap-2">
                        <div>
                          <Label htmlFor="capital">New capital (₹)</Label>
                          <Input
                            id="capital"
                            type="number"
                            min="0"
                            step="1"
                            value={capitalValue}
                            onChange={(event) => setCapitalValue(event.target.value)}
                            placeholder={String(state.workspace.capital)}
                            className="w-40"
                          />
                        </div>
                        <div className="min-w-48 flex-1">
                          <Label htmlFor="capital-note">Reason (optional)</Label>
                          <Input
                            id="capital-note"
                            value={capitalNote}
                            onChange={(event) => setCapitalNote(event.target.value)}
                            placeholder="e.g. Reconciled to workbook opening cash"
                          />
                        </div>
                        <button type="submit" className={primaryButtonClass}>
                          Update capital
                        </button>
                        <button
                          type="button"
                          className={secondaryButtonClass}
                          onClick={() => {
                            setCapital(13000, "Reconciled to workbook opening cash ₹13,000.");
                            setNotice("Owner capital set to ₹13,000 from the workbook.");
                          }}
                        >
                          Use workbook ₹13,000
                        </button>
                      </div>
                      <p className="text-[11px] leading-4 text-on-surface-variant">
                        The original ₹26,000 vs ₹13,000 discrepancy stays flagged in the audit
                        trail. This records your chosen opening capital, it does not hide the fact.
                      </p>
                    </form>
                  ) : null}
                </div> : null}
              </Card>
            </div> : null}

        {section === "account" ? <div id="account" className="space-y-4 scroll-mt-6">
              <Card>
                <CardHeader
                  title="Subscriptions"
                  description="No billing, checkout or webhook flow is included in this build."
                  action={<Badge className="settings-account-badge" tone="neutral">Static card</Badge>}
                />
                <div className="p-5">
                  <div className="rounded-xl border border-dashed border-outline-variant bg-surface-container-low p-5 text-center">
                    <span className="settings-subscription-icon mx-auto flex size-11 items-center justify-center rounded-full">
                      <Sparkles className="size-5" aria-hidden />
                    </span>
                    <h3 className="mt-2 font-display text-[18px] font-semibold text-on-surface">
                      Subscriptions are coming soon
                    </h3>
                    <p className="mx-auto mt-1 max-w-sm text-[12px] leading-5 text-on-surface-variant">
                      {state.workspace.isDemo
                        ? "The seller ledger is free during the demo. Plan limits, invoices and payment collection are intentionally out of scope for this phase."
                        : "Plan limits, subscription invoices and payment collection are not enabled yet."}
                    </p>
                  </div>
                  <div className="mt-4 flex items-start gap-2 text-[11px] leading-4 text-on-surface-variant">
                    <Store className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
                    {state.workspace.isDemo
                      ? "No plan gating is enforced in the demo. The production schema reserves a workspace subscription table for later."
                      : "Subscription billing is not enabled for this workspace yet."}
                  </div>
                </div>
              </Card>

              <Card>
                <CardHeader
                  title="Workspace role model"
                  description={state.workspace.isDemo
                    ? "Explore the available role views. Live access is governed by membership and database RLS."
                    : "Your role comes from Supabase workspace membership and is enforced by database RLS."}
                  action={<Badge className="settings-account-badge" tone="secondary">{state.workspace.isDemo ? "3 workspace roles" : "Workspace role"}</Badge>}
                />
                <div className={`grid gap-3 p-4 ${state.workspace.isDemo ? "sm:grid-cols-2" : ""}`}>
                  {(state.workspace.isDemo ? Object.keys(ROLE_LABELS) as Role[] : [state.role]).map((role) => (
                    <div
                      key={role}
                      className={`rounded-xl border p-3 ${state.role === role
                        ? "settings-role-active border-primary-container"
                        : "border-outline-variant bg-surface-container-lowest"
                        }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-[12px] font-bold text-on-surface">
                          {role === "owner" ? (
                            <Crown className="size-3.5 text-primary" aria-hidden />
                          ) : role === "staff" ? (
                            <UserRoundCheck className="size-3.5 text-primary" aria-hidden />
                          ) : role === "ca" ? (
                            <ShieldCheck className="size-3.5 text-primary" aria-hidden />
                          ) : (
                            <ShieldCheck className="size-3.5 text-primary" aria-hidden />
                          )}
                          {ROLE_LABELS[role]}
                        </span>
                        {state.role === role ? <Badge className="settings-active-badge" tone="primary">Active</Badge> : null}
                      </div>
                      <p className="mt-1 text-[11px] leading-4 text-on-surface-variant">
                        {ROLE_DESCRIPTIONS[role]}
                      </p>
                      {canManage && state.workspace.isDemo ? (
                        <button
                          type="button"
                          className="mt-2 text-[11px] font-bold text-primary hover:underline"
                          onClick={() => {
                            setRole(role);
                            setNotice(`Demo view switched to ${ROLE_LABELS[role]}.`);
                          }}
                        >
                          Switch view
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              </Card>
            </div> : null}
          </section> : null}

      {section === "audit-history" || section === "demo-controls" ? <section className="settings-card-stack">
        {section === "audit-history" ? <div id="audit-history" className="scroll-mt-6">
              <Card>
                <CardHeader
                  title="Audit trail"
                  description={state.workspace.isDemo ? "Demo actions are shown here for this browser." : "Database triggers record workspace changes in Supabase."}
                  action={<Badge tone="neutral">{state.audit.length} entries</Badge>}
                />
                <div
                  tabIndex={0}
                  aria-label="Scrollable audit log"
                  className="settings-audit-log overflow-auto border-y border-outline-variant focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
                >
                  <table className="w-full min-w-[620px] text-left text-[12px]">
                    <thead className="sticky top-0 bg-surface-container-low text-[10px] uppercase tracking-[0.3px] text-on-surface-variant">
                      <tr>
                        <th className="px-4 py-2.5 font-bold">When</th>
                        <th className="px-3 py-2.5 font-bold">Actor</th>
                        <th className="px-3 py-2.5 font-bold">Action</th>
                        <th className="px-4 py-2.5 font-bold">Detail</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant">
                      {state.audit.map((entry) => (
                        <tr key={entry.id}>
                          <td className="px-4 py-2.5 font-mono text-[10px] text-on-surface-variant">
                            {new Date(entry.at).toLocaleString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </td>
                          <td className="px-3 py-2.5 text-on-surface">{entry.actor}</td>
                          <td className="px-3 py-2.5">
                            <Badge tone="neutral">{entry.action}</Badge>
                          </td>
                          <td className="px-4 py-2.5 leading-4 text-on-surface-variant">
                            {entry.detail}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {state.audit.length > 10 ? <p className="settings-audit-scroll-note border-t border-outline-variant px-4 py-2 text-[11px] text-on-surface-variant">Scroll within this table to review older activity.</p> : null}
              </Card>
            </div> : null}

            <div className="space-y-4">
              {state.workspace.isDemo && section === "demo-controls" ? <div id="demo-controls" className="scroll-mt-6"><Card>
                <CardHeader title="Demo controls" description="Local browser state only." />
                <div className="p-4">
                  <p className="text-[12px] leading-5 text-on-surface-variant">
                    State is stored under <code className="font-mono text-[11px]">cresco.demo.v1</code> in
                    this browser. Resetting restores the synthetic seed. Export a backup
                    before destructive changes, or restore from a saved archive.
                    <span className="ml-2 text-[10px] font-bold text-warning">
                      November 2026 fixture (provisional) — GST rates and HSN inferred from
                      demo‑data product master; flagged provisional — not for filing.
                    </span>
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={secondaryButtonClass}
                      onClick={() => {
                        const blob = new Blob([getArchive()], { type: "application/json" });
                        const url = URL.createObjectURL(blob);
                        const link = document.createElement("a");
                        link.href = url;
                        link.download = `cresco-books-${new Date().toISOString().slice(0, 10)}.json`;
                        link.click();
                        URL.revokeObjectURL(url);
                        setNotice("Workspace archive downloaded.");
                      }}
                    >
                      <Download className="size-4" aria-hidden />
                      Download backup
                    </button>
                    <button
                      type="button"
                      className={secondaryButtonClass}
                      onClick={() => archiveInput.current?.click()}
                    >
                      <Upload className="size-4" aria-hidden />
                      Restore archive
                    </button>
                    <button
                      type="button"
                      className={secondaryButtonClass}
                      onClick={() => {
                        resetDemo();
                        setNotice("Demo data restored to the original synthetic seed.");
                      }}
                    >
                      <RefreshCw className="size-4" aria-hidden />
                      Reset demo data
                    </button>
                    <div className="mt-3 flex flex-col gap-2">
                      <label className="text-[11px] font-bold text-on-surface">Add expense</label>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <Label htmlFor="expense-type">Type</Label>
                          <Input
                            id="expense-type"
                            value={expenseType}
                            onChange={(event) => setExpenseType(event.target.value)}
                            placeholder="e.g. Travel, Packaging, Office"
                            className="w-40"
                          />
                        </div>
                        <div>
                          <Label htmlFor="expense-amount">Amount (₹)</Label>
                          <Input
                            id="expense-amount"
                            type="number"
                            min="0"
                            step="1"
                            value={expenseAmount}
                            onChange={(event) => setExpenseAmount(event.target.value)}
                            className="w-40"
                          />
                        </div>
                      </div>
                      <Label htmlFor="expense-desc">Description</Label>
                      <Input
                        id="expense-desc"
                        value={expenseDesc}
                        onChange={(event) => setExpenseDesc(event.target.value)}
                        placeholder="e.g. Travel to client site"
                        className="w-full"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <Label htmlFor="expense-payment">Payment mode</Label>
                          <select
                            id="expense-payment"
                            value={expensePayment}
                            onChange={(event) => setExpensePayment(event.target.value)}
                            className="rounded-lg border border-outline-variant bg-surface-container-lowest p-2"
                          >
                            <option value="Cash">Cash</option>
                            <option value="UPI">UPI</option>
                            <option value="Bank Transfer">Bank Transfer</option>
                          </select>
                        </div>
                        <div></div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (!expenseType || !expenseAmount || Number(expenseAmount) <= 0) {
                            setNotice("Enter valid expense type and amount > 0.");
                            return;
                          }
                          const saved = recordExpense({
                            date: todayLocalDate(),
                            type: expenseType,
                            description: expenseDesc,
                            amount: Number(expenseAmount),
                            paymentMode: expensePayment as "Cash" | "UPI" | "Bank Transfer",
                          });
                          if (!saved) {
                            setNotice("Expense could not be saved. Check the amount and your access.");
                            return;
                          }
                          setNotice(`Expense recorded: ${expenseType} · ₹${expenseAmount}. Added to cash flow.`);
                          setExpenseType("");
                          setExpenseDesc("");
                          setExpenseAmount("");
                          setExpensePayment("Cash");
                        }}
                      >
                        <ShieldCheck className="size-4" aria-hidden />
                        Record expense
                      </button>
                    </div>
                  </div>
                  <input
                    ref={archiveInput}
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={async (event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      if (!file) return;
                      const text = await file.text();
                      if (restoreState(text)) {
                        setNotice("Workspace restored from archive.");
                      } else {
                        setNotice("Restore failed: invalid archive or role may not restore.");
                      }
                    }}
                  />
                </div>
              </Card></div> : null}

            </div>
          </section> : null}
        </main>
      </div>
    </div>
  );
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <p className="text-[10px] font-bold uppercase tracking-[0.3px] text-on-surface-variant">
        {label}
      </p>
      <p
        className={`mt-0.5 text-[13px] text-on-surface ${mono ? "font-mono text-[12px]" : "font-semibold"
          }`}
      >
        {value}
      </p>
    </div>
  );
}

function DeliveryDefaults({ settings, canManage, onSave }: {
  settings: import("@/lib/types").WorkspaceSettings | undefined;
  canManage: boolean;
  onSave: (delivery: number, payment: number, fee: number) => boolean;
}) {
  const [delivery, setDelivery] = useState(String(settings?.assumed_delivery_days ?? 5));
  const [payment, setPayment] = useState(String(settings?.payment_days_after_delivery ?? 7));
  const [fee, setFee] = useState(String(settings?.default_return_fee ?? 157));
  const [message, setMessage] = useState("");
  return <Card>
    <CardHeader title="Delivery and payout defaults" description="Used to estimate delivery dates, payout due dates and customer return fees." />
    <form className="space-y-3 p-5" onSubmit={event => {
      event.preventDefault();
      setMessage(onSave(Number(delivery), Number(payment), Number(fee)) ? "Delivery defaults saved." : "Enter valid non-negative values.");
    }}>
      <div className="grid gap-3 sm:grid-cols-3">
        {([
          ["Days from dispatch to delivery", delivery, setDelivery, "1", "365"],
          ["Days from delivery to payout", payment, setPayment, "1", "365"],
          ["Default customer return fee (₹)", fee, setFee, "0.01", undefined],
        ] as const).map(([label, value, setter, step, max]) => <label key={label} className="grid gap-1 text-sm font-semibold">
          {label}<Input id={label.replace(/[^a-zA-Z]+/g, "-")} type="number" min="0" max={max} step={step} required disabled={!canManage} value={value} onChange={event => setter(event.target.value)} />
        </label>)}
      </div>
      {canManage ? <button className={primaryButtonClass} type="submit">Save delivery defaults</button> : null}
      {message ? <p role="status" className="text-sm">{message}</p> : null}
    </form>
  </Card>;
}
