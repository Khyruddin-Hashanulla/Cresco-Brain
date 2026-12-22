"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Card, Input, Label } from "@/components/ui";
import { cn } from "@/lib/cn";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isDemoMode } from "@/lib/supabase/config";
import { signedInDestination } from "@/lib/auth-destination";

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
  const [form, setForm] = useState({ mobile: "", businessStartedOn: "", platform: "", category: "", monthlyOrderVolume: "", state: "", website: "" });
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
          p_gstin: null,
          p_state: form.state,
          p_state_code: stateCodes[form.state],
          p_period_start: today,
          p_capital: 0,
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

  if (checking) return <main className="flex min-h-screen items-center justify-center bg-[#f7f8f6] text-sm text-[#61746b]">Preparing your business profile…</main>;

  return (
    <main className="min-h-screen bg-[#f7f8f6] px-4 py-8 text-[#17251f] sm:py-14">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-bold text-[#557064] hover:text-[#173e30]"><ArrowLeft className="size-4" /> Cresco home</Link>
        <Card className="mt-6 overflow-hidden border-[#e4ebe6] bg-white shadow-[0_24px_80px_-40px_rgba(23,62,48,.3)]">
          <div className="bg-[#173e30] px-6 py-7 text-white sm:px-9">
            <p className="text-xs font-bold uppercase tracking-[.18em] text-[#a9d4bd]">Business setup · Step 2 of 2</p>
            <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight">Complete your business profile</h1>
            <p className="mt-2 text-sm leading-6 text-white/70">A few details help us tailor your workspace for {businessName}.</p>
            <div className="mt-6 flex gap-2"><span className="h-1.5 flex-1 rounded-full bg-[#8dc7a7]"/><span className="h-1.5 flex-1 rounded-full bg-[#8dc7a7]"/></div>
          </div>
          <form onSubmit={handleSubmit} className="grid gap-5 px-6 py-7 sm:grid-cols-2 sm:px-9">
            {error ? <div className="sm:col-span-2 rounded-xl bg-red-50 p-4 text-sm leading-6 text-red-700" role="alert">{error}</div> : null}
            <div className="sm:col-span-2">
              <h2 className="text-xs font-bold uppercase tracking-wide text-[#557064]">Contact and start date</h2>
            </div>
            <div><Label htmlFor="mobile">Mobile number</Label><Input id="mobile" type="tel" autoComplete="tel" inputMode="tel" value={form.mobile} onChange={(event) => setForm({ ...form, mobile: event.target.value })} placeholder="+91 98765 43210" required /></div>
            <div><Label htmlFor="business-start">Business starting date</Label><Input id="business-start" type="date" max={today || undefined} value={form.businessStartedOn} onChange={(event) => setForm({ ...form, businessStartedOn: event.target.value })} required /></div>
            <div className="sm:col-span-2">
              <h2 className="border-t border-[#e4ebe6] pt-4 text-xs font-bold uppercase tracking-wide text-[#557064]">Business profile</h2>
            </div>
            <div><Label htmlFor="platform">Selling platform</Label><select id="platform" className="mt-1 h-11 w-full rounded-lg border border-outline-variant bg-white px-3 text-sm" value={form.platform} onChange={(event) => setForm({ ...form, platform: event.target.value })} required><option value="">Select a platform</option>{platforms.map((item) => <option key={item}>{item}</option>)}</select></div>
            <div><Label htmlFor="category">Business category</Label><select id="category" className="mt-1 h-11 w-full rounded-lg border border-outline-variant bg-white px-3 text-sm" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} required><option value="">Select a category</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></div>
            <div><Label htmlFor="volume">Monthly order volume</Label><select id="volume" className="mt-1 h-11 w-full rounded-lg border border-outline-variant bg-white px-3 text-sm" value={form.monthlyOrderVolume} onChange={(event) => setForm({ ...form, monthlyOrderVolume: event.target.value })} required><option value="">Select a range</option>{orderVolumes.map((item) => <option key={item}>{item}</option>)}</select></div>
            <div><Label htmlFor="state">Business location (State)</Label><select id="state" className="mt-1 h-11 w-full rounded-lg border border-outline-variant bg-white px-3 text-sm" value={form.state} onChange={(event) => setForm({ ...form, state: event.target.value })} required><option value="">Select a state</option>{states.map((item) => <option key={item}>{item}</option>)}</select></div>
            <div className="sm:col-span-2"><Label htmlFor="website">Business website <span className="font-normal text-[#829187]">(optional)</span></Label><Input id="website" type="url" autoComplete="url" value={form.website} onChange={(event) => setForm({ ...form, website: event.target.value })} placeholder="https://yourbusiness.com" /></div>
            <div className="mt-2 flex flex-col-reverse gap-3 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
              <Link href="/auth/login" className="text-center text-sm font-bold text-[#557064] hover:underline sm:text-left">Need to sign in again?</Link>
              <button type="submit" disabled={loading} className={cn("inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#173e30] px-6 text-sm font-bold text-white transition hover:bg-[#235a43] disabled:cursor-not-allowed disabled:opacity-60")}>{loading ? "Saving profile…" : "Complete setup"}<ArrowRight className="size-4" /></button>
            </div>
          </form>
        </Card>
      </div>
    </main>
  );
}
