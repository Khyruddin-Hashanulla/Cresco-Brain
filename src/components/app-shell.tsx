"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  Calculator,
  Bell,
  ChevronDown,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Package,
  RefreshCw,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Truck,
  Upload,
  UserRoundCheck,
  Wallet,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { computeCashPosition, formatINR } from "@/lib/accounting";
import { can, ROLE_DESCRIPTIONS, ROLE_LABELS } from "@/lib/permissions";
import type { Permission } from "@/lib/permissions";
import type { Role } from "@/lib/types";
import BrandLogo from "@/components/brand-logo";
import { useDemo } from "@/components/demo-provider";
import { Badge, primaryButtonClass } from "@/components/ui";
import { cn } from "@/lib/cn";
import { ThemeToggle } from "@/components/theme-toggle";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isDemoMode } from "@/lib/supabase/config";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  permission: Permission;
  subtitle: string;
};

const NAV_ITEMS: NavItem[] = [
  {
    href: "/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    permission: "view:dashboard",
    subtitle: "Net sales, GST, cash and stock at a glance",
  },
  {
    href: "/notifications",
    label: "Notifications",
    icon: Bell,
    permission: "view:notifications",
    subtitle: "Account notices and platform updates",
  },
  {
    href: "/purchases",
    label: "Purchases",
    icon: Truck,
    permission: "view:purchases",
    subtitle: "Supplier bills, stock-in and payables",
  },
  {
    href: "/products",
    label: "Products & Stock",
    icon: Package,
    permission: "view:products",
    subtitle: "Product master, HSN and live stock",
  },
  {
    href: "/sales",
    label: "Sales & Orders",
    icon: ShoppingBag,
    permission: "view:sales",
    subtitle: "Invoices, credit notes and GST documents",
  },
  {
    href: "/calculator",
    label: "Pricing Calculator",
    icon: Calculator,
    permission: "view:calculator",
    subtitle: "GST-inclusive break-even and margin",
  },
  {
    href: "/expenses",
    label: "Expenses & Cash",
    icon: Wallet,
    permission: "view:expenses",
    subtitle: "Operating expenses and capital",
  },
  {
    href: "/imports",
    label: "Marketplace Imports",
    icon: Upload,
    permission: "view:imports",
    subtitle: "Staging, SKU mapping and reconciliation",
  },
  {
    href: "/ca-pack",
    label: "CA Pack",
    icon: FileText,
    permission: "view:ca",
    subtitle: "Draft Q3 review pack for your CA",
  },
  {
    href: "/team-access",
    label: "Team Access",
    icon: UserRoundCheck,
    permission: "view:settings",
    subtitle: "Members, invitations and workspace roles",
  },
  {
    href: "/settings",
    label: "Settings",
    icon: Settings,
    permission: "view:settings",
    subtitle: "Workspace profile, roles and audit",
  },
];

const MOBILE_ITEMS = ["/dashboard", "/sales", "/products", "/ca-pack"];
const IMPORTS_ENABLED = process.env.NEXT_PUBLIC_ENABLE_IMPORTS !== "false";

function roleOptions(): Role[] {
  return ["owner", "staff", "ca"];
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { state, hydrated, connectionStatus, connectionError, persistenceError, setRole, resetDemo, signOut } = useDemo();
  const [moreOpen, setMoreOpen] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  useEffect(() => {
    if (!hydrated || isDemoMode() || connectionStatus !== "live") return;
    const supabase = createSupabaseBrowserClient();
    let active = true;
    const refresh = async () => {
      const { count, error } = await supabase.from("user_notifications").select("id", { count: "exact", head: true }).is("read_at", null);
      if (!error && active) setUnreadNotifications(count ?? 0);
    };
    void refresh();
    const interval = window.setInterval(() => { void refresh(); }, 30000);
    const onFocus = () => { void refresh(); };
    const onUpdated = () => { void refresh(); };
    window.addEventListener("focus", onFocus);
    window.addEventListener("cresco-notifications-updated", onUpdated);
    const channel = supabase.channel("customer-notification-badge")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "user_notifications" }, () => { void refresh(); })
      .subscribe();
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("cresco-notifications-updated", onUpdated);
      void supabase.removeChannel(channel);
    };
  }, [connectionStatus, hydrated]);

  useEffect(() => {
    const configured = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const project = configured ? new URL(configured).host : "not configured (demo mode)";
    console.warn(`[Cresco] Supabase target: ${project}. Check this target before imports or migrations.`);
  }, []);

  const allowed = useMemo(
    () => NAV_ITEMS.filter((item) => can(state.role, item.permission) && (item.href !== "/imports" || IMPORTS_ENABLED)),
    [state.role],
  );
  const isNavActive = (href: string) => pathname === href || (href === "/ca-pack" && pathname.startsWith("/ca-pack/")) || (href === "/settings" && pathname.startsWith("/settings/"));
  const active = NAV_ITEMS.find((item) => isNavActive(item.href)) || NAV_ITEMS[0];
  const cashPosition = useMemo(() => computeCashPosition(state), [state]);
  const mobileItems = allowed.filter((item) => MOBILE_ITEMS.includes(item.href));

  useEffect(() => {
    if (hydrated && connectionStatus === "signed_out") {
      router.replace("/");
    }
  }, [connectionStatus, hydrated, router]);

  useEffect(() => {
    if (hydrated && connectionStatus === "pending_invitation") {
      router.replace("/auth/accept-invite");
    }
  }, [connectionStatus, hydrated, router]);

  const dormantRoute = <div hidden aria-hidden="true">{children}</div>;

  if (!hydrated || connectionStatus === "loading") {
    return <>{dormantRoute}<div className="flex min-h-screen items-center justify-center text-sm text-on-surface-variant">Connecting to your ledger…</div></>;
  }

  if (connectionStatus === "signed_out") {
    return <>{dormantRoute}<div className="flex min-h-screen items-center justify-center text-sm text-on-surface-variant">Redirecting to sign in…</div></>;
  }

  if (connectionStatus === "pending_invitation") {
    return <>{dormantRoute}<div className="flex min-h-screen items-center justify-center text-sm text-on-surface-variant">Opening your team invitation…</div></>;
  }

  if (connectionStatus === "needs_workspace" || connectionStatus === "error") {
    return (
      <>{dormantRoute}<div className="flex min-h-screen items-center justify-center p-5">
        <div className="max-w-lg rounded-xl border border-outline-variant bg-surface-container-lowest p-6">
          <h1 className="font-display text-lg font-semibold text-on-surface">
            {connectionStatus === "needs_workspace" ? "No business workspace is linked" : "Could not connect to Supabase"}
          </h1>
          <p className="mt-2 text-sm leading-6 text-on-surface-variant">
            {connectionStatus === "needs_workspace"
              ? connectionError || "Sign up with your business details, then sign in again to finish setting up the workspace."
              : connectionError || "Check the public Supabase URL and anon or publishable key, then restart the dev server."}
          </p>
          <Link href="/auth/login" className={cn(primaryButtonClass, "mt-4")}>Go to sign in</Link>
        </div>
      </div></>
    );
  }

  return (
    <div className="cresco-app-shell min-h-screen lg:flex">
      <aside className={cn("cresco-app-sidebar hidden shrink-0 flex-col justify-between overflow-y-auto text-white lg:sticky lg:top-0 lg:flex lg:h-svh lg:self-start", sidebarCollapsed ? "w-16" : "w-60")}>
        <div>
          <Link href="/" aria-label="Home page" className="flex items-center gap-3 border-b border-white/15 px-4 py-4 text-white transition-colors hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary">
            <span className="cresco-app-mark flex size-9 shrink-0 items-center justify-center rounded-lg text-white"><BrandLogo compact height={36} /></span>
            {!sidebarCollapsed ? <span className="font-display text-base font-bold">Cresco Brain</span> : null}
          </Link>
          <nav className="space-y-4 px-3 py-4" aria-label="Main navigation">
            {[
              { title: "", paths: ["/dashboard"] },
              { title: "Business", paths: ["/sales", "/purchases", "/products", "/expenses"] },
              { title: "Tools", paths: ["/imports", "/calculator", "/ca-pack"] },
              { title: "Workspace", paths: ["/notifications", "/team-access", "/settings"] },
            ].map(group => {
              const items = group.paths.flatMap(path => allowed.filter(item => item.href === path));
              if (!items.length) return null;
              return <div key={group.title || "home"}>
                {group.title && !sidebarCollapsed ? <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-wider text-[#a9c4d4]">{group.title}</p> : null}
                <div className="space-y-1">{items.map(item => {
                  const Icon = item.icon;
                  return <Link key={item.href} href={item.href} title={sidebarCollapsed ? item.label : undefined}
                    aria-label={sidebarCollapsed ? item.label : undefined} aria-current={isNavActive(item.href) ? "page" : undefined}
                    className={cn("flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-semibold transition-colors",
                      isNavActive(item.href) ? "bg-[#b9f06a] text-black" : "text-[#e1eaf0] hover:bg-white/10")}>
                    <span className="relative flex size-5 shrink-0 items-center justify-center"><Icon className="size-4" aria-hidden />{item.href === "/notifications" && unreadNotifications > 0 ? <span className="absolute -right-2 -top-1 size-2 rounded-full bg-red-500 ring-2 ring-[#07160f]" aria-label={`${unreadNotifications} unread notifications`} /> : null}</span>{!sidebarCollapsed ? <span className="flex min-w-0 flex-1 items-center justify-between gap-2">{item.label}{item.href === "/notifications" && unreadNotifications > 0 ? <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] leading-none text-white">{unreadNotifications > 99 ? "99+" : unreadNotifications}</span> : null}</span> : null}
                  </Link>;
                })}</div>
              </div>;
            })}
          </nav>
        </div>
        {!sidebarCollapsed ? <div className="m-3 rounded-xl bg-white/10 p-3">
          <p className="truncate text-sm font-bold">{state.workspace.name}</p>
          <p className="mt-0.5 truncate text-xs text-[#c3d6e1]">{ROLE_LABELS[state.role]} · {state.workspace.gstin || "Workspace"}</p>
          {state.workspace.isDemo ? <button type="button" onClick={resetDemo} className="mt-2 text-xs text-white underline">Reset demo data</button> : null}
          <p className="mt-2 text-xs text-[#c3d6e1]">Closing cash {formatINR(cashPosition.closingCash)}</p>
        </div> : null}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col lg:min-h-0">
        <header className="cresco-topbar sticky top-0 z-30 border-b border-outline-variant px-4 py-3 lg:px-8">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <button type="button" onClick={() => setSidebarCollapsed(value => !value)} className="hidden size-9 items-center justify-center rounded-lg border border-outline-variant bg-white text-[#345064] lg:flex" aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}>
                {sidebarCollapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
              </button>
              <Link href="/" aria-label="Cresco Brain home page" className="cresco-mobile-brand flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg lg:hidden">
                <BrandLogo compact height={34} />
              </Link>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="truncate font-display text-[18px] font-semibold leading-6 text-on-surface">
                    {active.label}
                  </h1>
                  {state.workspace.isDemo ? <Badge tone="warning" className="hidden sm:inline-flex">
                    Demo
                  </Badge> : null}
                </div>
                <p className={cn("truncate text-[12px] leading-[18px] text-on-surface-variant", pathname === "/dashboard" && "hidden")}>
                  {active.subtitle}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <div className="hidden lg:block"><ThemeToggle /></div>
              <div className="relative hidden sm:block">
                {state.workspace.isDemo ? <>
                  <button
                    type="button"
                    onClick={() => setRoleOpen((open) => !open)}
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-left text-[12px] font-bold text-on-surface hover:bg-surface-container-low"
                    aria-haspopup="listbox"
                    aria-expanded={roleOpen}
                  >
                    <ShieldCheck className="size-4 text-primary" aria-hidden />
                    <span className="hidden md:inline">Viewing as </span>
                    {ROLE_LABELS[state.role]}
                    <ChevronDown className="size-3.5" aria-hidden />
                  </button>
                  {roleOpen ? (
                    <div className="absolute right-0 z-40 mt-2 w-72 rounded-xl border border-outline-variant bg-surface-container-lowest p-2 shadow-[0_12px_32px_rgba(25,27,35,0.12)]">
                      <p className="px-2 pb-2 pt-1 text-[11px] leading-4 text-on-surface-variant">
                        Demo-only role switch. In production, roles come from
                        workspace membership and RLS.
                      </p>
                      {roleOptions().map((role) => (
                        <button
                          key={role}
                          type="button"
                          onClick={() => {
                            setRole(role);
                            setRoleOpen(false);
                          }}
                          className={cn(
                            "flex w-full flex-col rounded-lg px-2 py-2 text-left hover:bg-surface-container-low",
                            state.role === role && "bg-surface-container-low",
                          )}
                        >
                          <span className="text-[13px] font-bold text-on-surface">
                            {ROLE_LABELS[role]}
                          </span>
                          <span className="text-[11px] leading-4 text-on-surface-variant">
                            {ROLE_DESCRIPTIONS[role]}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </> : <div className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#45664d] bg-[#13291e] px-3 text-[12px] font-bold text-[#e8f2e7] shadow-sm"><ShieldCheck className="size-4 shrink-0 text-[#b9f06a]" aria-hidden /><span className="whitespace-nowrap">{ROLE_LABELS[state.role]}</span></div>}
              </div>
              {pathname !== "/dashboard" && can(state.role, "manage:sales") ? (
                <Link href="/sales#record-sale" onClick={(event) => {
                  if (pathname === "/sales") {
                    event.preventDefault();
                    window.dispatchEvent(new Event("cresco:record-sale"));
                  }
                }} className={cn(primaryButtonClass, "h-9 px-3 sm:h-10 sm:px-4")}>
                  <ShoppingBag className="size-4" aria-hidden />
                  <span className="hidden sm:inline">Record sale</span>
                </Link>
              ) : null}
              {!state.workspace.isDemo ? (
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="inline-flex size-10 items-center justify-center rounded-lg border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low"
                  aria-label="Sign out"
                  title="Sign out"
                >
                  <LogOut className="size-4" aria-hidden />
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setMoreOpen(true)}
                className="inline-flex size-10 items-center justify-center rounded-lg border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low lg:hidden"
                aria-label="Open workspace navigation"
              >
                <Menu className="size-4" aria-hidden />
              </button>
            </div>
          </div>
        </header>

        <main className={cn("mx-auto w-full max-w-[1600px] flex-1 px-4 py-5 pb-24 lg:px-8 lg:py-8 lg:pb-8")}>
          {connectionError && connectionStatus === "live" ? (
            <div className="mb-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-[12px] leading-5 text-red-800" role="alert">
              Supabase could not save the latest change: {connectionError}. Refresh after resolving this error to load the last saved data.
            </div>
          ) : null}
          {persistenceError && connectionStatus === "demo" ? (
            <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[12px] leading-5 text-amber-900" role="alert">
              {persistenceError}
            </div>
          ) : null}
          {children}
        </main>

        <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-outline-variant bg-surface-container-lowest px-1 py-1.5 lg:hidden">
          {mobileItems.map((item) => {
            const Icon = item.icon;
            const isActive = isNavActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-bold",
                  isActive ? "text-primary" : "text-on-surface-variant",
                )}
              >
                <Icon className="size-4" aria-hidden />
                {item.label === "Products & Stock" ? "Stock" : item.label === "CA Pack" ? "CA Pack" : item.label}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-bold text-on-surface-variant"
          >
            <Menu className="size-4" aria-hidden />
            More
          </button>
        </nav>
      </div>

      {moreOpen ? (
        <div className="fixed inset-0 z-50 flex items-end bg-on-surface/40 p-0 sm:items-center sm:justify-center sm:p-4 lg:hidden">
          <div className="max-h-[85vh] w-full overflow-y-auto rounded-t-xl border border-outline-variant bg-surface-container-lowest p-4 sm:max-w-lg sm:rounded-xl">
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <div>
                <p className="font-display text-[16px] font-semibold text-on-surface">
                  Workspace
                </p>
                <p className="text-[11px] text-on-surface-variant">
                  {state.workspace.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="flex size-8 items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container-low"
                aria-label="Close navigation"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
            <div className="mt-3 grid gap-1">
              {allowed.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMoreOpen(false)}
                    className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-surface-container-low"
                  >
                    <Icon className="size-4 text-primary" aria-hidden />
                <span className="flex min-w-0 flex-1 items-center justify-between gap-3">
                  <span>
                      <span className="block text-[13px] font-bold text-on-surface">
                        {item.label}
                      </span>
                      <span className="block text-[11px] leading-4 text-on-surface-variant">
                        {item.subtitle}
                      </span>
                  </span>
                  {item.href === "/notifications" && unreadNotifications > 0 ? <span className="rounded-full bg-red-500 px-2 py-1 text-[10px] font-bold text-white">{unreadNotifications > 99 ? "99+" : unreadNotifications}</span> : null}
                    </span>
                  </Link>
                );
              })}
            </div>
            <div className="mt-3 border-t border-outline-variant pt-3">
              <ThemeToggle />
            </div>
            {state.workspace.isDemo ? <div className="mt-4 border-t border-outline-variant pt-3">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.3px] text-on-surface-variant">
                Demo role
              </p>
              <select
                value={state.role}
                onChange={(event) => setRole(event.target.value as Role)}
                className="h-10 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-[13px] font-bold text-on-surface"
              >
                {roleOptions().map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABELS[role]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={resetDemo}
                className="mt-2 inline-flex items-center gap-1.5 text-[12px] font-bold text-primary hover:underline"
              >
                <RefreshCw className="size-3.5" aria-hidden />
                Reset demo data
              </button>
            </div> : null}
          </div>
        </div>
      ) : null}

      {!hydrated ? (
        <div className="pointer-events-none fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-full border border-outline-variant bg-surface-container-lowest px-3 py-1 text-[11px] text-on-surface-variant shadow-sm">
          Connecting to ledger…
        </div>
      ) : null}
    </div>
  );
}
