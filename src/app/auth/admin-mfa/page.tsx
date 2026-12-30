"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import BrandLogo from "@/components/brand-logo";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type MfaStep = "loading" | "setup" | "verify";

export default function AdminMfaPage() {
  const router = useRouter();
  const [step, setStep] = useState<MfaStep>("loading");
  const [destination, setDestination] = useState("/admin/panel");
  const [factorId, setFactorId] = useState("");
  const [qrCode, setQrCode] = useState("");
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const prepare = async () => {
      const next = new URLSearchParams(window.location.search).get("next") || "/admin/panel";
      const safeNext = next.startsWith("/admin/") && !next.startsWith("//") ? next : "/admin/panel";
      setDestination(safeNext);
      const supabase = createSupabaseBrowserClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/auth/login");
        return;
      }
      let { data: profile, error: profileError } = await supabase.from("profiles").select("platform_role,account_status").eq("id", user.id).maybeSingle();
      if (profileError) {
        const legacyProfile = await supabase.from("profiles").select("platform_role").eq("id", user.id).maybeSingle();
        profile = legacyProfile.data ? { ...legacyProfile.data, account_status: "active" } : null;
      }
      if (profile?.platform_role !== "admin" || profile.account_status === "suspended") {
        router.replace(profile?.account_status === "suspended" ? "/account-suspended" : "/");
        return;
      }
      const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assurance?.currentLevel === "aal2") {
        router.replace(safeNext);
        return;
      }
      const { data, error: factorsError } = await supabase.auth.mfa.listFactors();
      if (!active) return;
      if (factorsError) {
        setError(factorsError.message);
        setStep("setup");
        return;
      }
      const verifiedTotp = data.totp.find((factor) => factor.status === "verified");
      if (verifiedTotp) {
        setFactorId(verifiedTotp.id);
        setStep("verify");
      } else {
        setStep("setup");
      }
    };
    void prepare();
    return () => { active = false; };
  }, [router]);

  const startSetup = async () => {
    setBusy(true);
    setError("");
    try {
      const { data, error: enrollError } = await createSupabaseBrowserClient().auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Cresco Brain platform admin",
      });
      if (enrollError) throw enrollError;
      setFactorId(data.id);
      setQrCode(data.totp.qr_code);
      setSecret(data.totp.secret);
    } catch (enrollError) {
      setError(enrollError instanceof Error ? enrollError.message : "Could not start authenticator setup.");
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!factorId) return;
    setBusy(true);
    setError("");
    try {
      const supabase = createSupabaseBrowserClient();
      const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId });
      if (challengeError) throw challengeError;
      const { error: verifyError } = await supabase.auth.mfa.verify({ factorId, challengeId: challenge.id, code: code.trim() });
      if (verifyError) throw verifyError;
      router.replace(destination);
      router.refresh();
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : "The authenticator code could not be verified.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="account-theme flex min-h-svh items-center justify-center bg-[#f4f7fa] px-4 py-10 text-[#192b39]">
      <section className="w-full max-w-lg rounded-2xl border border-[#dce3e9] bg-white p-7 shadow-sm sm:p-9">
        <BrandLogo variant="light" height={34} />
        <p className="mt-8 text-xs font-bold uppercase tracking-[.16em] text-[#087c76]">Platform administrator security</p>
        <h1 className="mt-2 font-display text-2xl font-bold">Two-step verification</h1>
        <p className="mt-3 text-sm leading-6 text-[#526578]">Use an authenticator app to protect platform administration. This check is required before opening the admin dashboard.</p>
        <p className="mt-2 text-xs leading-5 text-[#687b8a]">If you lose access to your authenticator, contact platform support to reset the factor on your admin account.</p>
        {error ? <p className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p> : null}
        {step === "loading" ? <p className="mt-6 text-sm text-[#526578]">Checking your security setup…</p> : null}
        {step === "setup" ? <div className="mt-6">
          {qrCode ? <>
            <p className="text-sm font-semibold">Scan this code with an authenticator app, then enter the six-digit code.</p>
            <div className="mt-4 flex justify-center rounded-xl bg-white p-4"><img src={qrCode} alt="Authenticator setup QR code" className="size-48" /></div>
            <p className="mt-3 break-all text-xs text-[#526578]">Setup key: <span className="font-mono font-bold text-[#192b39]">{secret}</span></p>
            <form onSubmit={verifyCode} className="mt-5 grid gap-3">
              <label htmlFor="admin-mfa-code" className="text-xs font-bold">Authenticator code</label>
              <input id="admin-mfa-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} required className="h-11 rounded-lg border border-[#cbd5de] bg-white px-3 text-center font-mono text-lg tracking-[.35em] text-[#192b39]" />
              <button type="submit" disabled={busy || code.length !== 6} className="mt-2 h-11 rounded-lg bg-[#087c76] px-4 text-sm font-bold text-white hover:bg-[#066c67] disabled:opacity-50">{busy ? "Verifying…" : "Enable and continue"}</button>
            </form>
          </> : <button type="button" onClick={() => void startSetup()} disabled={busy} className="mt-2 h-11 rounded-lg bg-[#087c76] px-4 text-sm font-bold text-white hover:bg-[#066c67] disabled:opacity-50">{busy ? "Preparing…" : "Set up authenticator"}</button>}
        </div> : null}
        {step === "verify" ? <form onSubmit={verifyCode} className="mt-6 grid gap-3">
          <label htmlFor="admin-mfa-code" className="text-xs font-bold">Authenticator code</label>
          <input id="admin-mfa-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} required className="h-11 rounded-lg border border-[#cbd5de] bg-white px-3 text-center font-mono text-lg tracking-[.35em] text-[#192b39]" />
          <button type="submit" disabled={busy || code.length !== 6} className="mt-2 h-11 rounded-lg bg-[#087c76] px-4 text-sm font-bold text-white hover:bg-[#066c67] disabled:opacity-50">{busy ? "Verifying…" : "Verify and continue"}</button>
        </form> : null}
      </section>
    </main>
  );
}
