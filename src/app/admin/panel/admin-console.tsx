"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BellRing, ChevronDown, CircleDollarSign, Download, Eye, LogOut, RefreshCw, Search, Send, ShieldAlert, Users, WalletCards, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui";
import BrandLogo from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Customer = { id: string; email: string | null; full_name: string | null; created_at: string; account_status: "active" | "suspended" };
type Subscription = { user_id: string; provider: string; plan_name: string; status: string; amount: number; currency: string; updated_at: string };
type Metrics = { customer_count: number; paid_subscriber_count: number; payment_record_count: number; successful_payment_total: number };
type Audience = "all" | "free" | "paid" | "user";
type NotificationRecord = { id: string; recipient_id: string; created_by: string | null; title: string; message: string; created_at: string; read_at: string | null };
type AuditRecord = { id: number; actor_email: string | null; action: string; entity_type: string | null; detail: Record<string, unknown>; created_at: string };
type Payment = { id: string; user_id: string; provider: string; currency: string; amount: number; status: string; paid_at: string | null; created_at: string };
type BillingHealth = { active_subscriptions: number; trialing_subscriptions: number; past_due_subscriptions: number; canceled_subscriptions: number; incomplete_subscriptions: number; successful_payments: number; pending_payments: number; failed_payments: number; refunded_payments: number; latest_payment_record_at: string | null; latest_subscription_update_at: string | null };
type NotificationCampaign = { id: string; title: string; message: string; created_at: string; recipients: NotificationRecord[] };
type WorkspaceMember = { id: string; workspace_id: string; user_id: string; email: string | null; role: string; status: string; created_at: string };
type Workspace = { id: string; name: string };

function formatMoney(amount: number, currency: string) {
  try {
    return Number(amount).toLocaleString("en-IN", { style: "currency", currency, maximumFractionDigits: 0 });
  } catch {
    return `${currency} ${Number(amount).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
  }
}

function downloadCsv(filename: string, columns: string[], rows: Array<Array<string | number | null>>) {
  const quote = (value: string | number | null) => {
    const raw = String(value ?? "");
    const safe = /^[\t\r ]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const csv = [columns, ...rows].map((row) => row.map(quote).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function fetchAllPages<T>(fetchPage: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (let start = 0; ; start += 500) {
    const { data, error } = await fetchPage(start, start + 499);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    rows.push(...page);
    if (page.length < 500) return rows;
  }
}

function MetricCard({ label, value, detail, icon: Icon }: { label: string; value: string; detail: string; icon: LucideIcon }) {
  return <Card className="p-5"><div className="flex items-center justify-between"><p className="text-sm font-bold text-on-surface-variant">{label}</p><span className="admin-stat-icon flex size-9 items-center justify-center rounded-xl"><Icon className="size-4" aria-hidden /></span></div><p className="mt-4 font-display text-3xl font-extrabold tabular-nums">{value}</p><p className="mt-1 text-xs leading-5 text-on-surface-variant">{detail}</p></Card>;
}

export default function AdminConsole() {
  const router = useRouter();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [billingHealth, setBillingHealth] = useState<BillingHealth | null>(null);
  const [workspaceMembers, setWorkspaceMembers] = useState<WorkspaceMember[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditRecord[]>([]);
  const [search, setSearch] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [pendingSuspendCustomer, setPendingSuspendCustomer] = useState<Customer | null>(null);
  const [statusSavingCustomerId, setStatusSavingCustomerId] = useState("");
  const [statusError, setStatusError] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [expandedCampaignId, setExpandedCampaignId] = useState("");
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
      const customerRowsPromise = fetchAllPages<Customer>((start, end) => supabase.from("profiles").select("id,email,full_name,created_at,account_status").eq("platform_role", "customer").order("created_at", { ascending: false }).range(start, end))
        .catch(async () => {
          const legacyRows = await fetchAllPages<Omit<Customer, "account_status">>((start, end) => supabase.from("profiles").select("id,email,full_name,created_at").eq("platform_role", "customer").order("created_at", { ascending: false }).range(start, end));
          return legacyRows.map((customer) => ({ ...customer, account_status: "active" as const }));
        });
      const [metricsResult, customerRows, subscriptionRows, notificationRows, auditRows, paymentRows, billingHealthResult, memberRows, workspaceRows] = await Promise.all([
        supabase.rpc("get_platform_admin_metrics"),
        customerRowsPromise,
        fetchAllPages<Subscription>((start, end) => supabase.from("subscriptions").select("user_id,provider,plan_name,status,amount,currency,updated_at").order("updated_at", { ascending: false }).range(start, end)),
        fetchAllPages<NotificationRecord>((start, end) => supabase.from("user_notifications").select("id,recipient_id,created_by,title,message,created_at,read_at").order("created_at", { ascending: false }).range(start, end)),
        fetchAllPages<AuditRecord>((start, end) => supabase.from("audit_logs").select("id,actor_email,action,entity_type,detail,created_at").is("workspace_id", null).order("created_at", { ascending: false }).range(start, end)),
        fetchAllPages<Payment>((start, end) => supabase.from("subscription_payments").select("id,user_id,provider,currency,amount,status,paid_at,created_at").order("created_at", { ascending: false }).range(start, end)),
        supabase.rpc("get_platform_admin_billing_health"),
        fetchAllPages<WorkspaceMember>((start, end) => supabase.from("workspace_members").select("id,workspace_id,user_id,email,role,status,created_at").order("created_at", { ascending: false }).range(start, end)),
        fetchAllPages<Workspace>((start, end) => supabase.from("workspaces").select("id,name").order("created_at", { ascending: false }).range(start, end)),
      ]);
      if (metricsResult.error) throw metricsResult.error;
      const metricPayload = Array.isArray(metricsResult.data) ? metricsResult.data[0] : metricsResult.data;
      setMetrics((metricPayload ?? null) as Metrics | null);
      setCustomers(customerRows);
      setSubscriptions(subscriptionRows);
      setPayments(paymentRows);
      const billingPayload = Array.isArray(billingHealthResult.data) ? billingHealthResult.data[0] : billingHealthResult.data;
      setBillingHealth((billingPayload ?? {
        active_subscriptions: subscriptionRows.filter((item) => item.status === "active").length,
        trialing_subscriptions: subscriptionRows.filter((item) => item.status === "trialing").length,
        past_due_subscriptions: subscriptionRows.filter((item) => item.status === "past_due").length,
        canceled_subscriptions: subscriptionRows.filter((item) => item.status === "canceled").length,
        incomplete_subscriptions: subscriptionRows.filter((item) => item.status === "incomplete").length,
        successful_payments: paymentRows.filter((item) => item.status === "succeeded").length,
        pending_payments: paymentRows.filter((item) => item.status === "pending").length,
        failed_payments: paymentRows.filter((item) => item.status === "failed").length,
        refunded_payments: paymentRows.filter((item) => item.status === "refunded").length,
        latest_payment_record_at: paymentRows[0]?.created_at ?? null,
        latest_subscription_update_at: subscriptionRows[0]?.updated_at ?? null,
      }) as BillingHealth);
      setNotifications(notificationRows);
      setAuditLogs(auditRows);
      setWorkspaceMembers(memberRows);
      setWorkspaces(workspaceRows);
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
  const filteredCustomers = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return customers.filter((customer) => {
      const day = customer.created_at.slice(0, 10);
      return (!query || `${customer.full_name ?? ""} ${customer.email ?? ""}`.toLocaleLowerCase().includes(query))
        && (!dateFrom || day >= dateFrom) && (!dateTo || day <= dateTo);
    });
  }, [customers, search, dateFrom, dateTo]);
  const filteredSubscriptions = subscriptions.filter((item) => {
    const day = item.updated_at.slice(0, 10);
    return (!dateFrom || day >= dateFrom) && (!dateTo || day <= dateTo);
  });
  const filteredPayments = payments.filter((item) => {
    const day = item.created_at.slice(0, 10);
    return (!dateFrom || day >= dateFrom) && (!dateTo || day <= dateTo);
  });
  const filteredNotifications = notifications.filter((item) => {
    const day = item.created_at.slice(0, 10);
    return (!dateFrom || day >= dateFrom) && (!dateTo || day <= dateTo);
  });
  const filteredAuditLogs = auditLogs.filter((item) => {
    const day = item.created_at.slice(0, 10);
    return (!dateFrom || day >= dateFrom) && (!dateTo || day <= dateTo);
  });
  const notificationCampaigns = useMemo(() => {
    const groups = new Map<string, NotificationCampaign>();
    for (const notification of filteredNotifications) {
      const id = `${notification.created_by ?? "system"}:${notification.created_at}:${notification.title}:${notification.message}`;
      const group = groups.get(id) ?? { id, title: notification.title, message: notification.message, created_at: notification.created_at, recipients: [] };
      group.recipients.push(notification);
      groups.set(id, group);
    }
    return [...groups.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }, [filteredNotifications]);
  const selectedCustomer = customers.find((customer) => customer.id === selectedCustomerId);
  const selectedSubscriptions = subscriptions.filter((subscription) => subscription.user_id === selectedCustomerId);
  const selectedNotifications = notifications.filter((notification) => notification.recipient_id === selectedCustomerId);
  const selectedWorkspaceMemberships = workspaceMembers.filter((member) => member.user_id === selectedCustomerId);
  const paidSubscriptions = filteredSubscriptions.filter((subscription) => ["active", "trialing"].includes(subscription.status) && Number(subscription.amount) > 0);

  const signOut = async () => {
    await createSupabaseBrowserClient().auth.signOut();
    router.replace("/");
  };

  const updateCustomerStatus = async (customer: Customer) => {
    if (customer.account_status === "active") {
      setStatusError("");
      setPendingSuspendCustomer(customer);
      return;
    }
    await saveCustomerStatus(customer, "active");
  };

  const saveCustomerStatus = async (customer: Customer, nextStatus: Customer["account_status"]) => {
    setStatusError("");
    setStatusSavingCustomerId(customer.id);
    try {
      const { error } = await createSupabaseBrowserClient().rpc("set_platform_customer_status", {
        p_user_id: customer.id,
        p_status: nextStatus,
      });
      if (error) throw error;
      if (nextStatus === "suspended") setPendingSuspendCustomer(null);
      await load();
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : "Could not update the customer account.");
    } finally {
      setStatusSavingCustomerId("");
    }
  };

  const confirmCustomerSuspension = async () => {
    if (!pendingSuspendCustomer || statusSavingCustomerId) return;
    await saveCustomerStatus(pendingSuspendCustomer, "suspended");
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
      void load();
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
    <main className="admin-console min-h-screen bg-background px-4 py-8 sm:px-7 lg:px-10">
      <div className="mx-auto max-w-7xl space-y-7">
        <div className="flex items-center gap-3">
          <BrandLogo variant="light" height={28} />
          <span className="text-xs font-bold uppercase tracking-[0.16em] text-on-surface-variant">Platform administration</span>
        </div>
        <PageHeader eyebrow="Cresco platform" title="Admin dashboard" description="Manage customer accounts, review verified subscription data, and send in-app announcements." actions={<><ThemeToggle /><button type="button" onClick={() => { setLoadError(""); setLoading(true); void load(); }} disabled={loading} className="inline-flex h-10 items-center gap-2 rounded-lg border border-outline-variant bg-surface-container-lowest px-4 text-sm font-bold hover:bg-surface-container-low disabled:opacity-50"><RefreshCw className="size-4" /> Refresh</button><button type="button" onClick={() => void signOut()} className="inline-flex h-10 items-center gap-2 rounded-lg border border-outline-variant bg-surface-container-lowest px-4 text-sm font-bold hover:bg-surface-container-low"><LogOut className="size-4" /> Sign out</button></>} />

        {loadError ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">{loadError}. Apply the platform admin migrations through 0032 and confirm this account has the platform Admin role.</div> : null}

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5" aria-label="Platform metrics">
          <MetricCard label="Customers" value={loading ? "…" : String(metrics?.customer_count ?? customers.length)} detail="Customer accounts on Cresco" icon={Users} />
          <MetricCard label="Paid subscribers" value={loading ? "…" : String(metrics?.paid_subscriber_count ?? 0)} detail="Active or trialing paid plans" icon={WalletCards} />
          <MetricCard label="Subscription payments" value={loading ? "…" : paymentTotal} detail={hasPaymentRecords ? `${metrics?.payment_record_count} provider records · INR successful total` : "Verified payment data has not been synced"} icon={CircleDollarSign} />
          <MetricCard label="Notification channel" value="In-app" detail="Messages appear in each customer’s Cresco inbox" icon={BellRing} />
          <MetricCard label="Past due accounts" value={loading ? "…" : String(billingHealth?.past_due_subscriptions ?? 0)} detail={`${billingHealth?.failed_payments ?? 0} failed payment records`} icon={CircleDollarSign} />
        </section>

        {!loading && !hasPaymentRecords ? <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">No payment records are synced yet. Connect a billing provider webhook to populate verified subscription and payment data.</div> : null}

        <Card className="flex flex-wrap items-end gap-3 p-4">
          <div><label htmlFor="admin-date-from" className="mb-1 block text-xs font-bold text-on-surface-variant">From</label><input id="admin-date-from" type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} className="h-10 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm" /></div>
          <div><label htmlFor="admin-date-to" className="mb-1 block text-xs font-bold text-on-surface-variant">To</label><input id="admin-date-to" type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} className="h-10 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm" /></div>
          <p className="pb-2 text-xs text-on-surface-variant">Date filters apply to records and CSV exports below.</p>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title="Billing operations" description="Subscription health, payment outcomes, and the latest provider data received" action={<button type="button" onClick={() => downloadCsv("cresco-payments.csv", ["Customer", "Email", "Provider", "Currency", "Amount", "Status", "Recorded at"], filteredPayments.map((item) => [customerNames.get(item.user_id) ?? "Customer", customers.find((customer) => customer.id === item.user_id)?.email ?? "", item.provider, item.currency, item.amount, item.status, item.created_at]))} className="inline-flex h-9 items-center gap-2 rounded-lg border border-outline-variant px-3 text-xs font-bold"><Download className="size-4" />Export payments</button>} />
          <div className="grid gap-3 border-b border-outline-variant p-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-lg bg-surface-container-low p-4"><p className="text-xs font-bold text-on-surface-variant">Active + trialing</p><p className="mt-1 font-display text-2xl font-extrabold">{Number(billingHealth?.active_subscriptions ?? 0) + Number(billingHealth?.trialing_subscriptions ?? 0)}</p><p className="mt-1 text-xs text-on-surface-variant">{billingHealth?.active_subscriptions ?? 0} active · {billingHealth?.trialing_subscriptions ?? 0} trialing</p></div>
            <div className="rounded-lg bg-surface-container-low p-4"><p className="text-xs font-bold text-on-surface-variant">Past due</p><p className="mt-1 font-display text-2xl font-extrabold">{billingHealth?.past_due_subscriptions ?? 0}</p><p className="mt-1 text-xs text-on-surface-variant">Subscriptions needing payment follow-up</p></div>
            <div className="rounded-lg bg-surface-container-low p-4"><p className="text-xs font-bold text-on-surface-variant">Failed payments</p><p className="mt-1 font-display text-2xl font-extrabold">{billingHealth?.failed_payments ?? 0}</p><p className="mt-1 text-xs text-on-surface-variant">{billingHealth?.pending_payments ?? 0} currently pending</p></div>
            <div className="rounded-lg bg-surface-container-low p-4"><p className="text-xs font-bold text-on-surface-variant">Latest payment record</p><p className="mt-2 text-sm font-bold">{billingHealth?.latest_payment_record_at ? new Date(billingHealth.latest_payment_record_at).toLocaleString() : "No records yet"}</p><p className="mt-1 text-xs text-on-surface-variant">{billingHealth?.latest_subscription_update_at ? `Subscription data updated ${new Date(billingHealth.latest_subscription_update_at).toLocaleString()}` : "No subscription updates received"}</p></div>
          </div>
          <p className="border-b border-outline-variant px-4 py-3 text-xs text-on-surface-variant">Canceled: {billingHealth?.canceled_subscriptions ?? 0} · Incomplete: {billingHealth?.incomplete_subscriptions ?? 0} · Successful payments: {billingHealth?.successful_payments ?? 0} · Refunded payments: {billingHealth?.refunded_payments ?? 0}</p>
          {filteredPayments.length ? <div className="max-h-[24rem] overflow-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="sticky top-0 bg-surface-container-low text-xs uppercase tracking-wide text-on-surface-variant"><tr><th className="px-5 py-3">Customer</th><th className="px-5 py-3">Provider</th><th className="px-5 py-3">Amount</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Recorded</th></tr></thead><tbody>{filteredPayments.slice(0, 50).map((payment) => <tr key={payment.id} className="border-t border-outline-variant"><td className="px-5 py-3 font-semibold">{customerNames.get(payment.user_id) ?? "Customer"}</td><td className="px-5 py-3">{payment.provider}</td><td className="px-5 py-3 tabular-nums">{formatMoney(payment.amount, payment.currency || "INR")}</td><td className="px-5 py-3"><Badge tone={payment.status === "succeeded" ? "success" : payment.status === "failed" ? "error" : payment.status === "refunded" ? "warning" : "neutral"}>{payment.status}</Badge></td><td className="whitespace-nowrap px-5 py-3 text-xs text-on-surface-variant">{new Date(payment.created_at).toLocaleString()}</td></tr>)}</tbody></table></div> : <p className="p-5 text-sm text-on-surface-variant">{payments.length ? "No payment records in this date range." : "No provider payment records are stored yet. This dashboard can show billing data after the billing provider integration writes subscription and payment events."}</p>}
        </Card>

        <div className="grid gap-6 xl:grid-cols-[1.15fr_.85fr]">
          <Card className="overflow-hidden">
            <CardHeader title="Current paid subscriptions" description="Provider-synced active or trialing subscriptions" action={<button type="button" onClick={() => downloadCsv("cresco-subscriptions.csv", ["Customer", "Email", "Provider", "Plan", "Status", "Currency", "Amount", "Updated at"], filteredSubscriptions.map((item) => [customerNames.get(item.user_id) ?? "Customer", customers.find((customer) => customer.id === item.user_id)?.email ?? "", item.provider, item.plan_name, item.status, item.currency, item.amount, item.updated_at]))} className="inline-flex h-9 items-center gap-2 rounded-lg border border-outline-variant px-3 text-xs font-bold"><Download className="size-4" />Export subscriptions</button>} />
            {paidSubscriptions.length ? <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead className="bg-surface-container-low text-xs uppercase tracking-wide text-on-surface-variant"><tr><th className="px-5 py-3">Customer</th><th className="px-5 py-3">Plan</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Rate</th></tr></thead><tbody>{paidSubscriptions.slice(0, 12).map((subscription, index) => <tr key={`${subscription.user_id}-${subscription.provider}-${index}`} className="border-t border-outline-variant"><td className="px-5 py-3 font-bold">{customerNames.get(subscription.user_id) ?? "Customer"}</td><td className="px-5 py-3">{subscription.plan_name}<span className="block text-xs text-on-surface-variant">{subscription.provider}</span></td><td className="px-5 py-3"><Badge tone="success">{subscription.status}</Badge></td><td className="px-5 py-3 text-right tabular-nums">{formatMoney(subscription.amount, subscription.currency || "INR")}</td></tr>)}</tbody></table></div> : <p className="p-6 text-sm text-on-surface-variant">{loading ? "Loading subscriptions…" : "No active paid subscription records synced yet."}</p>}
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
          <CardHeader title="Customer accounts" description={`${loading ? "Loading registered accounts…" : `${customers.length} registered customer account${customers.length === 1 ? "" : "s"}`}`} action={<button type="button" onClick={() => downloadCsv("cresco-customers.csv", ["Name", "Email", "Joined at", "Plan", "Account status"], filteredCustomers.map((customer) => [customer.full_name || "Customer", customer.email ?? "", customer.created_at, subscriptions.some((item) => item.user_id === customer.id && ["active", "trialing"].includes(item.status) && Number(item.amount) > 0) ? "Paid" : "Free", customer.account_status]))} className="inline-flex h-9 items-center gap-2 rounded-lg border border-outline-variant px-3 text-xs font-bold"><Download className="size-4" />Export customers</button>} />
          {statusError ? <p className="mx-4 mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{statusError}</p> : null}
          <div className="border-b border-outline-variant p-4"><label htmlFor="admin-customer-search" className="sr-only">Search customers</label><div className="relative max-w-md"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-on-surface-variant" /><input id="admin-customer-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name or email" className="h-10 w-full rounded-lg border border-outline-variant bg-surface-container-lowest pl-9 pr-3 text-sm" /></div></div>
          {filteredCustomers.length ? <div className="overflow-x-auto"><table className="w-full min-w-[820px] text-left text-sm"><thead className="bg-surface-container-low text-xs uppercase tracking-wide text-on-surface-variant"><tr><th className="px-5 py-3">Customer</th><th className="px-5 py-3">Email</th><th className="px-5 py-3">Joined</th><th className="px-5 py-3">Plan</th><th className="px-5 py-3">Access</th><th className="px-5 py-3 text-right">Actions</th></tr></thead><tbody>{filteredCustomers.map((customer) => {
            const hasPaidPlan = subscriptions.some((subscription) => subscription.user_id === customer.id && ["active", "trialing"].includes(subscription.status) && Number(subscription.amount) > 0);
            return <tr key={customer.id} className="border-t border-outline-variant"><td className="px-5 py-3 font-bold">{customer.full_name || "Customer"}</td><td className="px-5 py-3">{customer.email || "—"}</td><td className="px-5 py-3 text-on-surface-variant">{new Date(customer.created_at).toLocaleDateString()}</td><td className="px-5 py-3"><Badge tone={hasPaidPlan ? "success" : "neutral"}>{hasPaidPlan ? "Paid" : "Free"}</Badge></td><td className="px-5 py-3"><Badge tone={customer.account_status === "active" ? "success" : "warning"}>{customer.account_status}</Badge></td><td className="px-5 py-3 text-right"><div className="inline-flex gap-2"><button type="button" onClick={() => setSelectedCustomerId(selectedCustomerId === customer.id ? "" : customer.id)} className="inline-flex h-9 items-center gap-2 rounded-lg border border-outline-variant px-3 text-xs font-bold hover:bg-surface-container-low"><Eye className="size-4" />{selectedCustomerId === customer.id ? "Close" : "View"}</button><button type="button" onClick={() => void updateCustomerStatus(customer)} disabled={statusSavingCustomerId === customer.id} className="inline-flex h-9 items-center rounded-lg border border-outline-variant px-3 text-xs font-bold hover:bg-surface-container-low disabled:opacity-50">{statusSavingCustomerId === customer.id ? "Saving…" : customer.account_status === "active" ? "Suspend" : "Reactivate"}</button></div></td></tr>;
          })}</tbody></table></div> : <p className="p-6 text-sm text-on-surface-variant">{loading ? "Loading customers…" : search ? "No customers match that search." : "No customer accounts yet."}</p>}
          {selectedCustomer ? <div className="border-t border-outline-variant bg-surface-container-low p-5 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Customer detail</p><h3 className="mt-1 font-display text-lg font-bold">{selectedCustomer.full_name || "Customer"}</h3><p className="text-sm text-on-surface-variant">{selectedCustomer.email || "No email available"}</p></div><div className="flex gap-2"><Badge tone={selectedSubscriptions.some((item) => ["active", "trialing"].includes(item.status) && Number(item.amount) > 0) ? "success" : "neutral"}>{selectedSubscriptions.some((item) => ["active", "trialing"].includes(item.status) && Number(item.amount) > 0) ? "Paid" : "Free"}</Badge><Badge tone={selectedCustomer.account_status === "active" ? "success" : "warning"}>{selectedCustomer.account_status}</Badge></div></div><div className="mt-5 grid gap-5 md:grid-cols-2"><div><h4 className="text-sm font-bold">Subscription history</h4>{selectedSubscriptions.length ? selectedSubscriptions.map((item, index) => <p key={`${item.provider}-${index}`} className="mt-2 text-sm text-on-surface-variant">{item.plan_name} · {item.status} · {formatMoney(item.amount, item.currency || "INR")}</p>) : <p className="mt-2 text-sm text-on-surface-variant">No subscription records.</p>}<h4 className="mt-5 text-sm font-bold">Workspace and team access</h4>{selectedWorkspaceMemberships.length ? selectedWorkspaceMemberships.map((membership) => { const workspaceName = workspaces.find((workspace) => workspace.id === membership.workspace_id)?.name || "Workspace"; const teammates = workspaceMembers.filter((member) => member.workspace_id === membership.workspace_id && member.user_id !== selectedCustomerId); return <div key={membership.id} className="mt-2 rounded-lg border border-outline-variant bg-surface-container-lowest p-3"><p className="text-sm font-semibold">{workspaceName} · {membership.role}</p><p className="mt-1 text-xs text-on-surface-variant">Membership: {membership.status} · {teammates.length} other team member{teammates.length === 1 ? "" : "s"}</p>{teammates.slice(0, 5).map((member) => <p key={member.id} className="mt-1 text-xs text-on-surface-variant">{customers.find((customer) => customer.id === member.user_id)?.full_name || member.email || "Team member"} · {member.role} · {member.status}</p>)}</div>; }) : <p className="mt-2 text-sm text-on-surface-variant">No workspace memberships.</p>}</div><div><h4 className="text-sm font-bold">Recent notifications</h4>{selectedNotifications.length ? selectedNotifications.slice(0, 5).map((item) => <div key={item.id} className="mt-2 border-l-2 border-primary pl-3"><p className="text-sm font-semibold">{item.title} <span className="font-normal text-on-surface-variant">· {item.read_at ? "Read" : "Unread"}</span></p><p className="line-clamp-2 text-xs text-on-surface-variant">{item.message}</p></div>) : <p className="mt-2 text-sm text-on-surface-variant">No notifications sent.</p>}</div></div></div> : null}
        </Card>

        <div className="grid gap-6 xl:grid-cols-2">
          <Card className="overflow-hidden">
            <CardHeader title="Notification history" description="Announcements grouped by send, with recipient read status" action={<button type="button" onClick={() => downloadCsv("cresco-notifications.csv", ["Title", "Message", "Customer", "Sent at", "Read at"], filteredNotifications.map((item) => [item.title, item.message, customerNames.get(item.recipient_id) ?? "Customer", item.created_at, item.read_at]))} className="inline-flex h-9 items-center gap-2 rounded-lg border border-outline-variant px-3 text-xs font-bold"><Download className="size-4" />Export</button>} />
            {notificationCampaigns.length ? <div className="max-h-[28rem] overflow-auto divide-y divide-outline-variant">{notificationCampaigns.map((campaign) => {
              const readCount = campaign.recipients.filter((recipient) => recipient.read_at).length;
              const expanded = expandedCampaignId === campaign.id;
              return <section key={campaign.id}>
                <button type="button" onClick={() => setExpandedCampaignId(expanded ? "" : campaign.id)} aria-expanded={expanded} className="flex w-full items-start justify-between gap-4 p-4 text-left hover:bg-surface-container-low">
                  <span className="min-w-0"><span className="block truncate text-sm font-bold">{campaign.title}</span><span className="mt-1 block line-clamp-2 text-xs text-on-surface-variant">{campaign.message}</span><span className="mt-2 block text-[11px] text-on-surface-variant">{new Date(campaign.created_at).toLocaleString()} · {campaign.recipients.length} recipient{campaign.recipients.length === 1 ? "" : "s"}</span></span>
                  <span className="flex shrink-0 items-center gap-2"><Badge tone="success">{readCount} read</Badge><Badge tone="neutral">{campaign.recipients.length - readCount} unread</Badge><ChevronDown className={`size-4 transition-transform ${expanded ? "rotate-180" : ""}`} /></span>
                </button>
                {expanded ? <div className="grid gap-2 border-t border-outline-variant bg-surface-container-low p-4 sm:grid-cols-2">{campaign.recipients.map((recipient) => <div key={recipient.id} className="flex items-center justify-between gap-3 rounded-lg bg-surface-container-lowest px-3 py-2 text-xs"><span className="min-w-0 truncate font-semibold">{customerNames.get(recipient.recipient_id) ?? "Customer"}</span><Badge tone={recipient.read_at ? "success" : "neutral"}>{recipient.read_at ? "Read" : "Unread"}</Badge></div>)}</div> : null}
              </section>;
            })}</div> : <p className="p-6 text-sm text-on-surface-variant">No notifications match this date range.</p>}
          </Card>
          <Card className="overflow-hidden"><CardHeader title="Admin activity" description="Recent platform actions recorded in the audit log" action={<button type="button" onClick={() => downloadCsv("cresco-admin-activity.csv", ["Action", "Actor", "Entity", "Details", "Time"], filteredAuditLogs.map((item) => [item.action, item.actor_email ?? "System", item.entity_type ?? "", JSON.stringify(item.detail), item.created_at]))} className="inline-flex h-9 items-center gap-2 rounded-lg border border-outline-variant px-3 text-xs font-bold"><Download className="size-4" />Export</button>} />{filteredAuditLogs.length ? <div className="max-h-[28rem] overflow-auto"><table className="w-full min-w-[520px] text-left text-sm"><thead className="sticky top-0 bg-surface-container-low text-xs uppercase tracking-wide text-on-surface-variant"><tr><th className="px-5 py-3">Action</th><th className="px-5 py-3">Actor</th><th className="px-5 py-3">Details</th><th className="px-5 py-3">Time</th></tr></thead><tbody>{filteredAuditLogs.map((item) => <tr key={item.id} className="border-t border-outline-variant"><td className="px-5 py-3 font-bold">{item.action.replaceAll("_", " ")}</td><td className="px-5 py-3">{item.actor_email || "System"}</td><td className="max-w-[180px] truncate px-5 py-3 text-xs text-on-surface-variant">{typeof item.detail?.title === "string" ? item.detail.title : item.entity_type || "—"}</td><td className="whitespace-nowrap px-5 py-3 text-xs text-on-surface-variant">{new Date(item.created_at).toLocaleString()}</td></tr>)}</tbody></table></div> : <p className="p-6 text-sm text-on-surface-variant">No admin activity matches this date range.</p>}</Card>
        </div>
      </div>
      {pendingSuspendCustomer ? <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget && !statusSavingCustomerId) setPendingSuspendCustomer(null); }}>
        <section role="alertdialog" aria-modal="true" aria-labelledby="suspend-customer-title" aria-describedby="suspend-customer-description" className="w-full max-w-lg rounded-2xl border border-outline-variant bg-surface-container-lowest p-6 text-on-surface shadow-2xl sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-warning-container text-on-warning-container"><ShieldAlert className="size-5" aria-hidden /></span>
            <button type="button" aria-label="Close confirmation" disabled={Boolean(statusSavingCustomerId)} onClick={() => setPendingSuspendCustomer(null)} className="rounded-lg p-2 text-on-surface-variant hover:bg-surface-container-low disabled:opacity-50"><X className="size-4" /></button>
          </div>
          <p className="mt-5 text-xs font-bold uppercase tracking-[0.14em] text-on-surface-variant">Customer access</p>
          <h2 id="suspend-customer-title" className="mt-2 font-display text-xl font-bold">Suspend {pendingSuspendCustomer.full_name || pendingSuspendCustomer.email || "this customer"}?</h2>
          <p id="suspend-customer-description" className="mt-3 text-sm leading-6 text-on-surface-variant">Their workspace access will stop immediately. You can restore access later by reactivating the account.</p>
          {statusError ? <p role="alert" className="mt-4 rounded-lg border border-error/30 bg-error-container p-3 text-sm text-on-error-container">{statusError}</p> : null}
          <div className="mt-7 flex flex-col-reverse justify-end gap-3 sm:flex-row">
            <button type="button" disabled={Boolean(statusSavingCustomerId)} onClick={() => setPendingSuspendCustomer(null)} className="inline-flex h-11 items-center justify-center rounded-lg border border-outline-variant px-4 text-sm font-bold text-on-surface hover:bg-surface-container-low disabled:opacity-50">Cancel</button>
            <button type="button" disabled={Boolean(statusSavingCustomerId)} onClick={() => void confirmCustomerSuspension()} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-error px-4 text-sm font-bold text-on-error hover:opacity-90 disabled:cursor-wait disabled:opacity-60"><ShieldAlert className="size-4" />{statusSavingCustomerId ? "Suspending…" : "Suspend account"}</button>
          </div>
        </section>
      </div> : null}
    </main>
  );
}
