"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Circle } from "lucide-react";
import { Card, Input, Label } from "@/components/ui";
import BrandLogo from "@/components/brand-logo";
import { cn } from "@/lib/cn";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isDemoMode } from "@/lib/supabase/config";
import { signedInDestination } from "@/lib/auth-destination";
import { parseGstinRegistration, parseOwnerCapital } from "@/lib/onboarding-validation";

const platforms = ["Meesho", "Amazon", "Flipkart", "Shopify", "Own website", "Other"];
const categories = ["Home & Kitchen", "Fashion & Apparel", "Electronics", "Beauty & Personal Care", "Grocery", "Other"];
const orderVolumes = ["0–50 orders", "51–200 orders", "201–500 orders", "501–1,000 orders", "1,000+ orders"];
const stateCodes: Record<string, string> = {
  "Jammu and Kashmir": "01",
  "Himachal Pradesh": "02",
  Punjab: "03",
  Chandigarh: "04",
  Uttarakhand: "05",
  Haryana: "06",
  Delhi: "07",
  Rajasthan: "08",
  "Uttar Pradesh": "09",
  Bihar: "10",
  Sikkim: "11",
  "Arunachal Pradesh": "12",
  Nagaland: "13",
  Manipur: "14",
  Mizoram: "15",
  Tripura: "16",
  Meghalaya: "17",
  Assam: "18",
  "West Bengal": "19",
  Jharkhand: "20",
  Odisha: "21",
  Chhattisgarh: "22",
  "Madhya Pradesh": "23",
  Gujarat: "24",
  "Dadra and Nagar Haveli and Daman and Diu": "26",
  Maharashtra: "27",
  Karnataka: "29",
  Goa: "30",
  Lakshadweep: "31",
  Kerala: "32",
  "Tamil Nadu": "33",
  Puducherry: "34",
  "Andaman and Nicobar Islands": "35",
  Telangana: "36",
  "Andhra Pradesh": "37",
  Ladakh: "38",
};
const states = Object.keys(stateCodes).sort((a, b) => a.localeCompare(b));

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "Could not save your business profile. Please try again.";
}

export default function OnboardingPage() {
  const router = useRouter();
  const [form, setForm] = useState({ mobile: "", businessStartedOn: "", platform: "", category: "", monthlyOrderVolume: "", state: "", website: "", hasGstin: "", gstin: "", ownerCapital: "" });
  const [businessName, setBusinessName] = useState("your business");
  const [error, setError] = useState(() => isDemoMode() ? "Business profile setup needs a live Supabase account. Configure Supabase to continue." : "");
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(() => !isDemoMode());
  const [today, setToday] = useState("");

  /* eslint-disable react-hooks/set-state-in-effect -- Current date is read once on mount so prerender never evaluates new Date(). */
  useEffect(() => {
    setToday(new Date().toISOString().slice(0, 10));
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (isDemoMode()) return;
    const supabase = createSupabaseBrowserClient();
    let active = true;
    const prepare = async () => {
      try {
        const { data } = await supabase.auth.getUser();
        if (!active) return;
        if (!data.user) {
          router.replace("/auth/login?next=/onboarding");
          return;
        }
        const destination = await signedInDestination(supabase, data.user);
        if (!active) return;
        if (destination !== "/onboarding") {
          router.replace(destination);
          return;
        }
        const metadata = data.user.user_metadata ?? {};
        setBusinessName(String(metadata.business_name ?? "your business"));
        setChecking(false);
      } catch (cause) {
        if (active) {
          setError(errorMessage(cause));
          setChecking(false);
        }
      }
    };
    void prepare();
    return () => { active = false; };
  }, [router]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (form.businessStartedOn > new Date().toISOString().slice(0, 10)) {
      setError("Business starting date cannot be in the future.");
      return;
    }
    const registration = parseGstinRegistration(form.hasGstin, form.gstin, stateCodes[form.state] ?? "");
    if (registration.error) {
      setError(registration.error);
      return;
    }
    const ownerCapital = parseOwnerCapital(form.ownerCapital);
    if (ownerCapital === null) {
      setError("Enter a valid non-negative owner capital amount.");
      return;
    }
    const gstin = registration.gstin ?? "";
    const digits = form.mobile.replace(/\D/g, "");
    if (digits.length < 10 || digits.length > 15) {
      setError("Enter a valid mobile number, including the country code if needed.");
      return;
    }
    if (form.website && !/^https?:\/\//i.test(form.website.trim())) {
      setError("Enter the business website with https:// or http://, or leave it blank.");
      return;
    }
    if (isDemoMode()) {
      setError("Business profile setup needs a live Supabase account. Configure Supabase to continue.");
      return;
    }
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data: userData, error: userError } = await supabase.auth.getUser();
      const user = userData.user;
      if (userError || !user) {
        setError("Your session has expired. Sign in again to finish setting up your business.");
        router.replace("/auth/login?next=/onboarding");
        return;
      }
      const destination = await signedInDestination(supabase, user);
      if (destination !== "/onboarding") {
        router.replace(destination);
        return;
      }
      const metadata = user.user_metadata ?? {};
      const name = String(metadata.business_name ?? "").trim();
      if (!name) {
        setError("Your account is missing its business name. Please contact support.");
        return;
      }

      const memberResult = await supabase.from("workspace_members").select("workspace_id").eq("user_id", user.id).eq("status", "active").limit(1).maybeSingle();
      if (memberResult.error) throw memberResult.error;
      let workspaceId = memberResult.data?.workspace_id as string | undefined;
      if (!workspaceId) {
        const today = new Date().toISOString().slice(0, 10);
        const { data, error: workspaceError } = await supabase.rpc("create_workspace", {
          p_name: name,
          p_legal_name: name,
          p_trade_name: name,
          p_gstin: gstin || null,
          p_state: form.state,
          p_state_code: stateCodes[form.state],
          p_period_start: today,
          p_capital: ownerCapital,
        });
        if (workspaceError) throw workspaceError;
        workspaceId = data as string;
      }

      const { data: workspaceSettingsRow, error: settingsReadError } = await supabase
        .from("workspaces")
        .select("settings")
        .eq("id", workspaceId)
        .single();
      if (settingsReadError) throw settingsReadError;
      const currentSettings = workspaceSettingsRow.settings && typeof workspaceSettingsRow.settings === "object" && !Array.isArray(workspaceSettingsRow.settings)
        ? workspaceSettingsRow.settings as Record<string, unknown>
        : {};
      const { error: saveError } = await supabase.from("workspaces").update({
        state: form.state,
        state_code: stateCodes[form.state],
        gstin: gstin || null,
        capital: ownerCapital,
        mobile_number: digits,
        business_started_on: form.businessStartedOn,
        selling_platform: form.platform,
        business_category: form.category,
        monthly_order_volume: form.monthlyOrderVolume,
        business_website: form.website.trim() || null,
        settings: { ...currentSettings, pricing_defaults_prompt_pending: true },
      }).eq("id", workspaceId);
      if (saveError) throw saveError;

      const { error: metadataError } = await supabase.auth.updateUser({ data: { business_profile_complete: true } });
      if (metadataError) throw metadataError;
      window.location.replace("/dashboard");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const setupProgress = [
    { label: "Business profile", detail: "Business & GST", complete: Boolean(businessName.trim() && businessName !== "your business" && form.state && !parseGstinRegistration(form.hasGstin, form.gstin, stateCodes[form.state] ?? "").error && parseOwnerCapital(form.ownerCapital) !== null) },
    { label: "Contact details", detail: "Mobile & start date", complete: Boolean(form.mobile.replace(/\D/g, "").length >= 10 && form.mobile.replace(/\D/g, "").length <= 15 && form.businessStartedOn) },
    { label: "Sales profile", detail: "Platforms & activity", complete: Boolean(form.platform && form.category && form.monthlyOrderVolume) },
  ];

  if (checking) return <main className="flex min-h-screen items-center justify-center bg-[#f7f8f6] text-sm text-[#61746b]">Preparing your business profile…</main>;

  return (
    <main className="account-theme business-onboarding min-h-screen bg-[#f3f6f9] text-[#19232e]">
      <header className="border-b border-[#dce5ef] bg-white">
        <div className="mx-auto flex h-[76px] max-w-7xl items-center justify-between px-5 sm:px-8">
          <Link href="/" aria-label="Cresco Brain home" className="inline-flex items-center gap-3 text-lg font-bold tracking-tight text-[#19232e]">
            <BrandLogo variant="light" compact height={40} />
            Cresco Brain
          </Link>
          <span className="text-sm font-semibold text-[#52647a]">Guided business setup</span>
        </div>
      </header>
      <div className="flex min-h-[calc(100vh-76px)] items-center justify-center px-4 py-10 sm:px-6 sm:py-14">
        <div className="w-full max-w-4xl">
          <div className="mb-5 grid gap-3 sm:grid-cols-3" aria-label="Business setup progress">
            {setupProgress.map((step) => (
              <div key={step.label} aria-label={`${step.label}: ${step.complete ? "complete" : "incomplete"}`} className={cn("business-setup-step flex min-h-[76px] items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition-colors", step.complete ? "is-complete border-2 border-[#087c76] bg-[#ccfbf1] text-[#075e59]" : "is-incomplete border-[#dce5ef] bg-white text-[#52647a]")}>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide">{step.label}</p>
                  <p className="mt-1 text-sm font-semibold">{step.detail}</p>
                </div>
                {step.complete ? <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#087c76] text-white"><Check className="size-4" aria-hidden /></span> : <Circle className="size-6 shrink-0 text-[#c2ccd8]" aria-hidden />}
              </div>
            ))}
          </div>
          <Card className="business-onboarding-card overflow-hidden rounded-2xl border border-[#dce5ef] bg-white shadow-[0_12px_36px_-24px_rgba(20,52,73,.35)]">
            <form onSubmit={handleSubmit} className="grid gap-5 p-5 sm:grid-cols-2 sm:p-8">
              <div className="sm:col-span-2">
                <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">Tell us about your business</h1>
                <p className="mt-1.5 text-sm leading-6 text-[#52647a]">Complete these details to set up your workspace for {businessName}.</p>
              </div>
              {error ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-700 sm:col-span-2" role="alert">{error}</div> : null}
              <div>
                <Label htmlFor="business-name">Business name</Label>
                <Input id="business-name" value={businessName === "your business" ? "" : businessName} readOnly placeholder="Business name from your account" className="mt-1 h-11 w-full rounded-lg border border-[#dce5ef] bg-[#f8fafc] px-3 text-sm text-[#19232e] shadow-none" />
              </div>
              <div><Label htmlFor="state">Home state</Label><select id="state" className="mt-1 h-11 w-full rounded-lg border border-outline-variant bg-white px-3 text-sm" value={form.state} onChange={(event) => setForm({ ...form, state: event.target.value })} required><option value="">Select a state</option>{states.map((item) => <option key={item}>{item}</option>)}</select></div>
              <fieldset className="sm:col-span-2">
                <legend className="text-sm font-semibold text-[#19232e]">Does your business have a GSTIN?</legend>
                <div className="mt-2 flex flex-wrap gap-3">
                  {[{ value: "yes", label: "Yes, my business is GST-registered" }, { value: "no", label: "No, my business does not have a GSTIN" }].map((option) => (
                    <label key={option.value} className="business-gstin-option inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-[#dce5ef] bg-white px-3 text-sm text-[#19232e]">
                      <input type="radio" name="has-gstin" value={option.value} checked={form.hasGstin === option.value} onChange={() => setForm({ ...form, hasGstin: option.value, gstin: option.value === "no" ? "" : form.gstin })} required />
                      {option.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              {form.hasGstin === "yes" ? <div className="sm:col-span-2"><Label htmlFor="gstin">Business GSTIN</Label><Input id="gstin" autoComplete="off" autoCapitalize="characters" maxLength={15} value={form.gstin} onChange={(event) => setForm({ ...form, gstin: event.target.value.toUpperCase() })} placeholder="15-character GSTIN" required /></div> : null}
              <div><Label htmlFor="owner-capital">Owner capital (₹)</Label><Input id="owner-capital" type="number" min="0" step="0.01" inputMode="decimal" value={form.ownerCapital} onChange={(event) => setForm({ ...form, ownerCapital: event.target.value })} placeholder="Enter opening owner capital" required /><p className="mt-1 text-[11px] leading-4 text-[#687b8a]">Enter the owner’s opening capital contributed to this business.</p></div>
              <div><Label htmlFor="mobile">Mobile number</Label><Input id="mobile" type="tel" autoComplete="tel" inputMode="tel" value={form.mobile} onChange={(event) => setForm({ ...form, mobile: event.target.value })} placeholder="+91 98765 43210" required /></div>
              <div><Label htmlFor="business-start">Business starting date</Label><Input id="business-start" type="date" max={today || undefined} value={form.businessStartedOn} onChange={(event) => setForm({ ...form, businessStartedOn: event.target.value })} required /></div>
              <div><Label htmlFor="platform">Selling platform</Label><select id="platform" className="mt-1 h-11 w-full rounded-lg border border-outline-variant bg-white px-3 text-sm" value={form.platform} onChange={(event) => setForm({ ...form, platform: event.target.value })} required><option value="">Select a platform</option>{platforms.map((item) => <option key={item}>{item}</option>)}</select></div>
              <div><Label htmlFor="category">Business category</Label><select id="category" className="mt-1 h-11 w-full rounded-lg border border-outline-variant bg-white px-3 text-sm" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} required><option value="">Select a category</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></div>
              <div><Label htmlFor="volume">Monthly order volume</Label><select id="volume" className="mt-1 h-11 w-full rounded-lg border border-outline-variant bg-white px-3 text-sm" value={form.monthlyOrderVolume} onChange={(event) => setForm({ ...form, monthlyOrderVolume: event.target.value })} required><option value="">Select a range</option>{orderVolumes.map((item) => <option key={item}>{item}</option>)}</select></div>
              <div><Label htmlFor="website">Business website <span className="font-normal text-[#829187]">(optional)</span></Label><Input id="website" type="url" autoComplete="url" value={form.website} onChange={(event) => setForm({ ...form, website: event.target.value })} placeholder="https://yourbusiness.com" /></div>
              <div className="mt-1 flex flex-col-reverse gap-3 border-t border-[#e2e8f0] pt-5 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
                <Link href="/auth/login" className="inline-flex items-center justify-center gap-2 text-sm font-semibold text-[#52647a] hover:text-[#087c76] sm:justify-start"><ArrowLeft className="size-4" /> Need to sign in again?</Link>
                <button type="submit" disabled={loading} className={cn("inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#087c76] px-6 text-sm font-bold text-white transition hover:bg-[#066963] disabled:cursor-not-allowed disabled:opacity-60")}>{loading ? "Saving profile…" : "Complete setup"}{!loading && <><Check className="size-4" /><ArrowRight className="size-4" /></>}</button>
              </div>
            </form>
          </Card>
        </div>
      </div>
    </main>
  );
}
