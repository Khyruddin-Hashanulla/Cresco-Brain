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
  Package,
  RefreshCw,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Truck,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { computeCashPosition, formatINR } from "@/lib/accounting";
import { can, ROLE_DESCRIPTIONS, ROLE_LABELS } from "@/lib/permissions";
import type { Permission } from "@/lib/permissions";
import type { Role } from "@/lib/types";
import { useDemo } from "@/components/demo-provider";
import { Badge, primaryButtonClass } from "@/components/ui";
import { cn } from "@/lib/cn";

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
    label: "Sales",
    icon: ShoppingBag,
    permission: "view:sales",
    subtitle: "Invoices, credit notes and GST documents",
  },
  {
    href: "/calculator",
    label: "Calculator",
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
    label: "Imports",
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
  const { state, hydrated, connectionStatus, connectionError, setRole, resetDemo, signOut } = useDemo();
  const [moreOpen, setMoreOpen] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);

  useEffect(() => {
    const configured = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const project = configured ? new URL(configured).host : "not configured (demo mode)";
    console.warn(`[Cresco] Supabase target: ${project}. Check this target before imports or migrations.`);
  }, []);

  const allowed = useMemo(
    () => NAV_ITEMS.filter((item) => can(state.role, item.permission) && (item.href !== "/imports" || IMPORTS_ENABLED)),
    [state.role],
  );
  const active =
    NAV_ITEMS.find((item) => pathname === item.href) || NAV_ITEMS[0];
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
    <div className="min-h-screen bg-background lg:flex lg:h-[100dvh] lg:overflow-hidden lg:min-h-0">
      <aside className="hidden w-64 shrink-0 border-r border-outline-variant bg-surface-container-lowest lg:flex lg:h-[100dvh] lg:flex-col lg:justify-between lg:overflow-y-auto">
        <div>
          <div className="flex items-center gap-3 px-6 pb-4 pt-6">
            <div className="flex size-9 items-center justify-center rounded-lg bg-primary font-display text-[16px] font-bold text-on-primary">
              C
            </div>
            <div className="min-w-0">
              <p className="truncate font-display text-[16px] font-semibold leading-6 text-on-surface">
                Cresco
              </p>
              <p className="truncate text-[12px] leading-[18px] text-on-surface-variant">
                Seller Ledger
              </p>
            </div>
          </div>
          <div className="px-4">
            <div className="rounded-lg border border-outline-variant bg-surface-container-low px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-on-surface-variant">
                  {state.workspace.name}
                </span>
                {state.workspace.isDemo ? <Badge tone="warning">DEMO</Badge> : null}
              </div>
              <p className="mt-0.5 truncate text-[11px] text-on-surface-variant">
                {state.workspace.gstin}
              </p>
            </div>
          </div>
          <nav className="mt-5 flex flex-col gap-1 px-4" aria-label="Main navigation">
            {allowed.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-[14px] font-bold transition-colors",
                    isActive
                      ? "bg-primary text-on-primary"
                      : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface",
                  )}
                >
                  <Icon className="size-4 shrink-0" aria-hidden />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
        <div className="m-4 rounded-xl border border-outline-variant bg-surface-container-low p-4">
          <p className="text-[11px] font-bold uppercase tracking-[0.3px] text-on-surface-variant">
            Closing cash
          </p>
          <p className="mt-1 font-display text-[20px] font-bold tabular-nums text-on-surface">
            {formatINR(cashPosition.closingCash)}
          </p>
          <p className="mt-1 text-[11px] leading-4 text-on-surface-variant">
            Opening cash {formatINR(cashPosition.openingCash)} · {state.workspace.isDemo ? "demo ledger" : "Supabase ledger"}
          </p>
          {state.workspace.isDemo ? <button
            type="button"
            onClick={resetDemo}
            className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-bold text-primary hover:underline"
          >
            <RefreshCw className="size-3.5" aria-hidden />
            Reset demo data
          </button> : null}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col lg:h-[100dvh] lg:min-h-0">
        <header className="sticky top-0 z-30 border-b border-outline-variant bg-surface-container-lowest/95 px-4 py-3 backdrop-blur lg:px-8">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex size-8 items-center justify-center rounded-lg bg-primary font-display text-[15px] font-bold text-on-primary lg:hidden">
                C
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="truncate font-display text-[18px] font-semibold leading-6 text-on-surface">
                    {active.label}
                  </h1>
                  {state.workspace.isDemo ? <Badge tone="warning" className="hidden sm:inline-flex">
                    Demo
                  </Badge> : null}
                </div>
                <p className="truncate text-[12px] leading-[18px] text-on-surface-variant">
                  {active.subtitle}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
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
                </> : <div className="inline-flex h-10 items-center gap-2 px-2 text-[12px] font-bold text-on-surface-variant"><ShieldCheck className="size-4 text-primary" aria-hidden />{ROLE_LABELS[state.role]}</div>}
              </div>
              {can(state.role, "manage:sales") ? (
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

        <main className={cn("mx-auto w-full max-w-[1600px] flex-1 px-4 py-5 pb-24 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:px-8 lg:py-8 lg:pb-8", pathname === "/sales" && "scrollbar-none")}>
          {connectionError && connectionStatus === "live" ? (
            <div className="mb-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-[12px] leading-5 text-red-800" role="alert">
              Supabase could not save the latest change: {connectionError}. Refresh after resolving this error to load the last saved data.
            </div>
          ) : null}
          {children}
        </main>

        <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-outline-variant bg-surface-container-lowest px-1 py-1.5 lg:hidden">
          {mobileItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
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
                    <span>
                      <span className="block text-[13px] font-bold text-on-surface">
                        {item.label}
                      </span>
                      <span className="block text-[11px] leading-4 text-on-surface-variant">
                        {item.subtitle}
                      </span>
                    </span>
                  </Link>
                );
              })}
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
