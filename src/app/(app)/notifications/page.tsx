"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isDemoMode } from "@/lib/supabase/config";

type Notification = { id: string; title: string; message: string; created_at: string; read_at: string | null };

function dateLabel(value: string) {
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(() => !isDemoMode());
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (isDemoMode()) return;
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error: queryError } = await supabase.from("user_notifications").select("id,title,message,created_at,read_at").order("created_at", { ascending: false }).limit(100);
      if (queryError) throw queryError;
      setNotifications((data ?? []) as Notification[]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load notifications.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isDemoMode()) return;
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const markRead = async (id: string) => {
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: updateError } = await supabase.from("user_notifications").update({ read_at: new Date().toISOString() }).eq("id", id).is("read_at", null);
      if (updateError) throw updateError;
      setNotifications((current) => current.map((notification) => notification.id === id ? { ...notification, read_at: new Date().toISOString() } : notification));
    } catch (readError) {
      setError(readError instanceof Error ? readError.message : "Could not update this notification.");
    }
  };

  const unreadCount = notifications.filter((notification) => !notification.read_at).length;

  return (
    <div className="notifications-workspace space-y-5">
      <PageHeader eyebrow="Your account" title="Notifications" description="Important updates from Cresco and your account." actions={unreadCount ? <Badge tone="primary">{unreadCount} unread</Badge> : undefined} />
      {error ? <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">{error}</div> : null}
      {isDemoMode() ? <Card className="p-6 text-sm leading-6 text-on-surface-variant">Notifications are available for signed-in customer accounts when Supabase is configured.</Card> : null}
      {!isDemoMode() && !loading && notifications.length === 0 ? <Card className="flex flex-col items-center p-10 text-center"><span className="flex size-12 items-center justify-center rounded-full bg-surface-container-low text-primary"><Bell className="size-5" /></span><p className="mt-4 font-display font-bold">You’re all caught up</p><p className="mt-1 text-sm text-on-surface-variant">New account and service updates will appear here.</p></Card> : null}
      {!isDemoMode() && notifications.length > 0 ? <Card className="overflow-hidden"><CardHeader title="Recent updates" description="Your latest account notifications" />{notifications.map((notification) => <article key={notification.id} className={`border-t border-outline-variant p-5 ${notification.read_at ? "bg-surface-container-lowest" : "bg-primary/5"}`}><div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0 max-w-4xl"><div className="flex flex-wrap items-center gap-2"><h2 className="font-bold text-on-surface">{notification.title}</h2>{!notification.read_at ? <Badge tone="primary">New</Badge> : null}</div><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-on-surface-variant">{notification.message}</p><p className="mt-3 text-xs text-on-surface-variant">{dateLabel(notification.created_at)}</p></div>{!notification.read_at ? <button type="button" onClick={() => void markRead(notification.id)} className="inline-flex shrink-0 self-start items-center gap-2 rounded-lg border border-outline-variant bg-white px-3 py-2 text-xs font-bold hover:bg-surface-container-low"><CheckCheck className="size-4" /> Mark read</button> : null}</div></article>)}</Card> : null}
      {loading ? <p className="py-5 text-center text-sm text-on-surface-variant">Loading notifications…</p> : null}
    </div>
  );
}
