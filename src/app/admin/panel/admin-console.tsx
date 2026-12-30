"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BellRing, CircleDollarSign, LogOut, RefreshCw, Send, Users, WalletCards } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui";
import BrandLogo from "@/components/brand-logo";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Customer = { id: string; email: string | null; full_name: string | null; created_at: string };
type Subscription = { user_id: string; provider: string; plan_name: string; status: string; amount: number; currency: string; updated_at: string };
type Metrics = { customer_count: number; paid_subscriber_count: number; payment_record_count: number; successful_payment_total: number };
type Audience = "all" | "free" | "paid" | "user";

function formatMoney(amount: number, currency: string) {
  try {
    return Number(amount).toLocaleString("en-IN", { style: "currency", currency, maximumFractionDigits: 0 });
  } catch {
    return `${currency} ${Number(amount).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
  }
}

function MetricCard({ label, value, detail, icon: Icon }: { label: string; value: string; detail: string; icon: LucideIcon }) {
  return <Card className="p-5"><div className="flex items-center justify-between"><p className="text-sm font-bold text-on-surface-variant">{label}</p><span className="flex size-9 items-center justify-center rounded-xl bg-surface-container-low text-primary"><Icon className="size-4" aria-hidden /></span></div><p className="mt-4 font-display text-3xl font-extrabold tabular-nums">{value}</p><p className="mt-1 text-xs leading-5 text-on-surface-variant">{detail}</p></Card>;
}

export default function AdminConsole() {
  const router = useRouter();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [audience, setAudience] = useState<Audience>("all");
  const [userId, setUserId] = useState("");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [sendNotice, setSendNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const supabase = createSupabaseBrowserClient();
      const [metricsResult, customerResult, subscriptionResult] = await Promise.all([
        supabase.rpc("get_platform_admin_metrics"),
        supabase.from("profiles").select("id,email,full_name,created_at").eq("platform_role", "customer").order("created_at", { ascending: false }),
        supabase.from("subscriptions").select("user_id,provider,plan_name,status,amount,currency,updated_at").in("status", ["active", "trialing"]).gt("amount", 0).order("updated_at", { ascending: false }),
      ]);
      if (metricsResult.error) throw metricsResult.error;
      if (customerResult.error) throw customerResult.error;
      if (subscriptionResult.error) throw subscriptionResult.error;
      const metricPayload = Array.isArray(metricsResult.data) ? metricsResult.data[0] : metricsResult.data;
      setMetrics((metricPayload ?? null) as Metrics | null);
      setCustomers((customerResult.data ?? []) as Customer[]);
      setSubscriptions((subscriptionResult.data ?? []) as Subscription[]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not load platform data.";
      setLoadError(message);
      if (/administrator access required|permission denied|row-level security/i.test(message)) router.replace("/");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const customerNames = useMemo(() => new Map(customers.map((customer) => [customer.id, customer.full_name || customer.email || "Customer"])), [customers]);

  const signOut = async () => {
    await createSupabaseBrowserClient().auth.signOut();
    router.replace("/");
  };

  const sendNotification = async (event: React.FormEvent) => {
    event.preventDefault();
    setSendError("");
    setSendNotice("");
    setSending(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.rpc("send_platform_notification", {
        p_title: title,
        p_message: message,
        p_audience: audience,
        p_user_id: audience === "user" ? userId : null,
      });
      if (error) throw error;
      setSendNotice(`In-app notification sent to ${data ?? 0} customer${data === 1 ? "" : "s"}.`);
      setTitle("");
      setMessage("");
    } catch (error) {
      setSendError(error instanceof Error ? error.message : "Could not send the notification.");
    } finally {
      setSending(false);
    }
  };

  const hasPaymentRecords = Number(metrics?.payment_record_count ?? 0) > 0;
  const paymentTotal = hasPaymentRecords
    ? formatMoney(metrics?.successful_payment_total ?? 0, "INR")
    : "No records";

  return (
    <main className="min-h-screen bg-background px-4 py-8 sm:px-7 lg:px-10">
      <div className="mx-auto max-w-7xl space-y-7">
        <div className="flex items-center gap-3">
          <BrandLogo variant="light" height={28} />
          <span className="text-xs font-bold uppercase tracking-[0.16em] text-on-surface-variant">Platform administration</span>
        </div>
        <PageHeader eyebrow="Cresco platform" title="Admin dashboard" description="Manage customer accounts, review verified subscription data, and send in-app announcements." actions={<><button type="button" onClick={() => { setLoadError(""); setLoading(true); void load(); }} disabled={loading} className="inline-flex h-10 items-center gap-2 rounded-lg border border-outline-variant bg-surface-container-lowest px-4 text-sm font-bold hover:bg-surface-container-low disabled:opacity-50"><RefreshCw className="size-4" /> Refresh</button><button type="button" onClick={() => void signOut()} className="inline-flex h-10 items-center gap-2 rounded-lg border border-outline-variant bg-surface-container-lowest px-4 text-sm font-bold hover:bg-surface-container-low"><LogOut className="size-4" /> Sign out</button></>} />

        {loadError ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">{loadError}. Apply migration 0003 and confirm this account has the platform Admin role.</div> : null}

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Platform metrics">
          <MetricCard label="Customers" value={loading ? "…" : String(metrics?.customer_count ?? customers.length)} detail="Customer accounts on Cresco" icon={Users} />
          <MetricCard label="Paid subscribers" value={loading ? "…" : String(metrics?.paid_subscriber_count ?? 0)} detail="Active or trialing paid plans" icon={WalletCards} />
          <MetricCard label="Subscription payments" value={loading ? "…" : paymentTotal} detail={hasPaymentRecords ? `${metrics?.payment_record_count} provider records · INR successful total` : "Verified payment data has not been synced"} icon={CircleDollarSign} />
          <MetricCard label="Notification channel" value="In-app" detail="Messages appear in each customer’s Cresco inbox" icon={BellRing} />
        </section>

        {!loading && !hasPaymentRecords ? <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">No payment records are synced yet. Connect a billing provider webhook to populate verified subscription and payment data.</div> : null}

        <div className="grid gap-6 xl:grid-cols-[1.15fr_.85fr]">
          <Card className="overflow-hidden">
            <CardHeader title="Current paid subscriptions" description="Provider-synced active or trialing subscriptions" />
            {subscriptions.length ? <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead className="bg-surface-container-low text-xs uppercase tracking-wide text-on-surface-variant"><tr><th className="px-5 py-3">Customer</th><th className="px-5 py-3">Plan</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Rate</th></tr></thead><tbody>{subscriptions.slice(0, 12).map((subscription, index) => <tr key={`${subscription.user_id}-${subscription.provider}-${index}`} className="border-t border-outline-variant"><td className="px-5 py-3 font-bold">{customerNames.get(subscription.user_id) ?? "Customer"}</td><td className="px-5 py-3">{subscription.plan_name}<span className="block text-xs text-on-surface-variant">{subscription.provider}</span></td><td className="px-5 py-3"><Badge tone="success">{subscription.status}</Badge></td><td className="px-5 py-3 text-right tabular-nums">{formatMoney(subscription.amount, subscription.currency || "INR")}</td></tr>)}</tbody></table></div> : <p className="p-6 text-sm text-on-surface-variant">{loading ? "Loading subscriptions…" : "No paid subscription records synced yet."}</p>}
          </Card>

          <Card className="p-5 sm:p-6">
            <div className="mb-5"><p className="font-display text-lg font-bold">Send an in-app notification</p><p className="mt-1 text-sm leading-5 text-on-surface-variant">Target all customers, free customers, paid customers, or one customer.</p></div>
            <form className="space-y-4" onSubmit={sendNotification}>
              {sendError ? <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{sendError}</p> : null}
              {sendNotice ? <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{sendNotice}</p> : null}
              <div><label htmlFor="audience" className="mb-1 block text-xs font-bold text-on-surface-variant">Recipients</label><select id="audience" value={audience} onChange={(event) => setAudience(event.target.value as Audience)} className="h-11 w-full rounded-lg border border-outline-variant bg-white px-3 text-sm"><option value="all">All customers</option><option value="free">Free customers</option><option value="paid">Paid customers</option><option value="user">One customer</option></select></div>
              {audience === "user" ? <div><label htmlFor="customer" className="mb-1 block text-xs font-bold text-on-surface-variant">Customer account</label><select id="customer" value={userId} onChange={(event) => setUserId(event.target.value)} required className="h-11 w-full rounded-lg border border-outline-variant bg-white px-3 text-sm"><option value="">Choose customer</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.full_name || customer.email || customer.id}{customer.email ? ` · ${customer.email}` : ""}</option>)}</select></div> : null}
              <div><label htmlFor="notification-title" className="mb-1 block text-xs font-bold text-on-surface-variant">Title</label><input id="notification-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} required className="h-11 w-full rounded-lg border border-outline-variant bg-white px-3 text-sm" placeholder="A quick update from Cresco" /></div>
              <div><label htmlFor="notification-message" className="mb-1 block text-xs font-bold text-on-surface-variant">Message</label><textarea id="notification-message" value={message} onChange={(event) => setMessage(event.target.value)} maxLength={2000} rows={5} required className="w-full resize-y rounded-lg border border-outline-variant bg-white px-3 py-2 text-sm leading-5" placeholder="Write a useful update for your customers…" /><p className="mt-1 text-right text-[11px] text-on-surface-variant">{message.length}/2000</p></div>
              <button type="submit" disabled={sending || loading || (audience === "user" && !userId)} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50"><Send className="size-4" />{sending ? "Sending…" : "Send notification"}</button>
            </form>
          </Card>
        </div>

        <Card className="overflow-hidden">
          <CardHeader title="Customer accounts" description={`${loading ? "Loading registered accounts…" : `${customers.length} registered customer account${customers.length === 1 ? "" : "s"}`}`} />
          {customers.length ? <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm"><thead className="bg-surface-container-low text-xs uppercase tracking-wide text-on-surface-variant"><tr><th className="px-5 py-3">Customer</th><th className="px-5 py-3">Email</th><th className="px-5 py-3">Joined</th><th className="px-5 py-3">Plan</th></tr></thead><tbody>{customers.map((customer) => {
            const hasPaidPlan = subscriptions.some((subscription) => subscription.user_id === customer.id);
            return <tr key={customer.id} className="border-t border-outline-variant"><td className="px-5 py-3 font-bold">{customer.full_name || "Customer"}</td><td className="px-5 py-3">{customer.email || "—"}</td><td className="px-5 py-3 text-on-surface-variant">{new Date(customer.created_at).toLocaleDateString()}</td><td className="px-5 py-3"><Badge tone={hasPaidPlan ? "success" : "neutral"}>{hasPaidPlan ? "Paid" : "Free"}</Badge></td></tr>;
          })}</tbody></table></div> : <p className="p-6 text-sm text-on-surface-variant">{loading ? "Loading customers…" : "No customer accounts yet."}</p>}
        </Card>
      </div>
    </main>
  );
}
