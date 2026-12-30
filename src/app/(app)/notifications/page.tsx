"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, Check, CheckCheck } from "lucide-react";
import { Badge, Card, PageHeader } from "@/components/ui";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isDemoMode } from "@/lib/supabase/config";

type Notification = { id: string; title: string; message: string; created_at: string; read_at: string | null };

function dateLabel(value: string) {
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [showAll, setShowAll] = useState(false);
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
      window.dispatchEvent(new Event("cresco-notifications-updated"));
    } catch (readError) {
      setError(readError instanceof Error ? readError.message : "Could not update this notification.");
    }
  };

  const unreadCount = notifications.filter((notification) => !notification.read_at).length;
  const visibleNotifications = showAll ? notifications : notifications.filter((notification) => !notification.read_at);

  return (
    <div className="notifications-workspace space-y-5">
      <PageHeader eyebrow="Your account" title="Notifications" description="Important updates from Cresco and your account." actions={unreadCount ? <Badge tone="primary">{unreadCount} unread</Badge> : undefined} />
      {error ? <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">{error}</div> : null}
      {isDemoMode() ? <Card className="p-6 text-sm leading-6 text-on-surface-variant">Notifications are available for signed-in customer accounts when Supabase is configured.</Card> : null}
      {!isDemoMode() && !loading ? <div className="notifications-filters" role="group" aria-label="Filter notifications">
        <button type="button" onClick={() => setShowAll(false)} aria-pressed={!showAll} className="notifications-filter">Unread <span>{unreadCount}</span></button>
        <button type="button" onClick={() => setShowAll(true)} aria-pressed={showAll} className="notifications-filter">All <span>{notifications.length}</span></button>
      </div> : null}
      {!isDemoMode() && !loading && visibleNotifications.length === 0 ? <Card className="notifications-empty"><span className="notifications-empty-icon"><Bell className="size-5" /></span><p className="mt-4 font-display text-lg font-bold">{showAll ? "No notifications yet" : "You’re all caught up"}</p><p className="mt-1 text-sm text-on-surface-variant">{showAll ? "New account and service updates will appear here." : "New notifications from Cresco will appear here."}</p></Card> : null}
      {!isDemoMode() && visibleNotifications.length > 0 ? <div className="notifications-list">{visibleNotifications.map((notification) => <article key={notification.id} className={`notification-item${notification.read_at ? " is-read" : " is-unread"}`}>
        <span className="notification-item-icon"><Bell className="size-5" aria-hidden /></span>
        <div className="notification-item-body"><div className="notification-item-heading"><h2>{notification.title}</h2>{!notification.read_at ? <Badge tone="primary">New</Badge> : null}</div><p>{notification.message}</p><time dateTime={notification.created_at}>{dateLabel(notification.created_at)}</time></div>
        {!notification.read_at ? <button type="button" onClick={() => void markRead(notification.id)} className="notification-mark-read"><CheckCheck className="size-4" /> Mark read</button> : <span className="notification-read-label"><Check className="size-4" /> Read</span>}
      </article>)}</div> : null}
      {loading ? <p className="py-5 text-center text-sm text-on-surface-variant">Loading notifications…</p> : null}
    </div>
  );
}
