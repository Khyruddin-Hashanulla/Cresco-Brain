"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Session } from "@supabase/supabase-js";
import { ArrowDown, ArrowRight, BarChart3, Boxes, Check, ChevronRight, CircleDollarSign, FileCheck2, Layers3, PackageCheck, ReceiptText, ShieldCheck, Sparkles, Target, TrendingUp } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isDemoMode } from "@/lib/supabase/config";
import { signedInDestination } from "@/lib/auth-destination";

const benefits = [
  { icon: BarChart3, title: "See the whole picture", text: "Bring sales and expenses into one view, so it is easier to understand how your business is moving." },
  { icon: Boxes, title: "Stay close to your stock", text: "Keep products, purchases and stock activity connected. Spot what needs attention before it catches you by surprise." },
  { icon: ReceiptText, title: "Keep records together", text: "Keep sales documents and supporting details organised for your own review and CA conversations." },
  { icon: CircleDollarSign, title: "Decide with context", text: "Review activity alongside costs and expenses to make more informed everyday business decisions." },
  { icon: ShieldCheck, title: "Give your team the right access", text: "Use business roles for Owners, Staff and CA reviewers, with access suited to their responsibilities." },
  { icon: TrendingUp, title: "Build consistent habits", text: "A clear workspace makes it easier to keep records current as orders, purchases and expenses happen." },
];
const steps = [
  { number: "01", title: "Create your account", text: "Start with your name, business details and a secure password." },
  { number: "02", title: "Complete your profile", text: "Add your location, selling channels and details that shape your workspace." },
  { number: "03", title: "Bring your work together", text: "Open your dashboard and begin organising products, purchases, sales and expenses." },
];
const goals = [
  { icon: Layers3, title: "Connected selling channels", text: "Make it simpler to bring marketplace activity into one dependable business view." },
  { icon: Target, title: "Useful business insights", text: "Turn everyday records into clearer signals about sales, stock and operating costs." },
  { icon: PackageCheck, title: "Smoother CA collaboration", text: "Keep building better ways to prepare and share the records your CA needs to review." },
];

export default function HomePage() {
  const [signedIn, setSignedIn] = useState(false);
  const [dashboardHref, setDashboardHref] = useState("/dashboard");
  const [checkingSession, setCheckingSession] = useState(() => !isDemoMode());
  const yearRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (yearRef.current) {
      yearRef.current.textContent = `© ${new Date().getFullYear()} Cresco Business Ledger`;
    }
  }, []);
  useEffect(() => {
    if (isDemoMode()) return;
    const supabase = createSupabaseBrowserClient();
    let active = true;
    const applySession = async (session: Session | null) => {
      let destination = "/dashboard";
      if (session) {
        try {
          destination = await signedInDestination(supabase, session.user);
        } catch {
          destination = "/dashboard";
        }
      }
      if (active) { setSignedIn(Boolean(session)); setDashboardHref(destination); setCheckingSession(false); }
    };
    void supabase.auth.getSession().then(({ data }) => { void applySession(data.session); });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => { void applySession(session); });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, []);
  const accountHref = signedIn ? dashboardHref : "/auth/signup";
  const accountLabel = signedIn ? "Open workspace" : "Get started";

  return (
    <main className="min-h-screen overflow-x-clip bg-background text-on-surface">
      <header className="sticky top-0 z-50 border-b border-outline-variant/40 bg-background/90 px-6 py-5 backdrop-blur lg:px-10">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between">
        <Link href="/" className="font-display text-xl font-extrabold tracking-tight text-primary">CRESCO<span className="text-secondary">.</span></Link>
        <nav className="hidden items-center gap-7 md:flex" aria-label="Main navigation"><a href="#benefits" className="text-sm font-semibold text-on-surface-variant hover:text-primary">Benefits</a><a href="#how-it-works" className="text-sm font-semibold text-on-surface-variant hover:text-primary">How it works</a><a href="#our-direction" className="text-sm font-semibold text-on-surface-variant hover:text-primary">Our direction</a></nav>
        <div className="flex items-center gap-2 sm:gap-3">{!checkingSession && (signedIn ? <Link href={dashboardHref} className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-4 text-sm font-bold text-on-primary transition hover:bg-primary-container sm:px-5">Dashboard <ArrowRight className="size-4" /></Link> : <><Link href="/auth/login" className="hidden rounded-full px-4 py-2.5 text-sm font-bold text-on-surface-variant transition hover:bg-surface-container-low sm:inline-flex">Sign in</Link><Link href="/auth/signup" className="inline-flex h-10 items-center rounded-full bg-primary px-4 text-sm font-bold text-on-primary shadow-sm transition hover:bg-primary-container sm:px-5">Create account</Link></>)}</div>
        </div>
      </header>

      <section className="hero-enter relative isolate mx-auto grid max-w-[1600px] gap-12 px-6 pb-20 pt-10 lg:grid-cols-[1fr_.92fr] lg:items-center lg:px-10 lg:pb-28 lg:pt-14">
        <div className="pointer-events-none absolute -left-40 top-0 -z-10 size-[27rem] rounded-full bg-secondary-container/70 blur-[105px]" /><div className="pointer-events-none absolute right-0 top-4 -z-10 size-[30rem] rounded-full bg-primary-container/10 blur-[110px]" />
        <div className="relative z-10"><div className="mb-6 inline-flex items-center gap-2 rounded-full border border-outline-variant/70 bg-surface-container-lowest/80 px-4 py-2 text-xs font-bold uppercase tracking-[.13em] text-primary shadow-sm backdrop-blur"><Sparkles className="size-4" /> A clearer way to run your business</div>
          <h1 className="max-w-2xl font-display text-[2.75rem] font-extrabold leading-[1.04] tracking-[-.045em] sm:text-6xl lg:text-[3.65rem] xl:text-[4.25rem]">Run with clarity. <span className="bg-gradient-to-r from-primary via-[#356c9d] to-[#7468a7] bg-clip-text text-transparent">Grow with confidence.</span></h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-on-surface-variant sm:text-lg sm:leading-8">Cresco brings sales, stock, expenses and business records into one practical workspace, built for the decisions you make every day.</p>
          {!checkingSession ? <div className="mt-8 flex flex-wrap items-center gap-3"><Link href={accountHref} className="group inline-flex h-13 items-center gap-3 rounded-full bg-primary px-6 font-bold text-on-primary shadow-lg shadow-primary/20 transition hover:-translate-y-0.5 hover:bg-primary-container">{accountLabel}<ArrowRight className="size-4 transition-transform group-hover:translate-x-1" /></Link>{!signedIn ? <Link href="/auth/login" className="inline-flex h-13 items-center rounded-full border border-outline-variant bg-surface-container-lowest/80 px-6 font-bold text-on-surface-variant transition hover:bg-surface-container-low">Sign in</Link> : null}</div> : <div className="mt-8 h-13 w-52 animate-pulse rounded-full bg-surface-container-high" />}
          <p className="mt-5 flex items-center gap-2 text-xs font-medium text-on-surface-variant"><ShieldCheck className="size-4 text-success" /> Your business records stay in your workspace.</p>
        </div>
        <div className="relative mx-auto w-full max-w-xl lg:justify-self-end">
          <div className="hero-glow absolute -inset-4 rounded-[2.5rem] bg-gradient-to-br from-primary/25 via-secondary-container/70 to-primary-container/20 blur-2xl sm:-inset-6" />
          <div className="hero-float relative rounded-[1.75rem] border border-white/80 bg-surface-container-lowest/95 p-4 shadow-[0_32px_90px_-35px_rgba(0,67,105,.35)] backdrop-blur-xl sm:rounded-[2rem] sm:p-6">
            <div className="flex items-center justify-between gap-3 border-b border-outline-variant/50 pb-4 sm:pb-5">
              <div className="flex min-w-0 items-center gap-3"><span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-[#7468a7] text-white shadow-md shadow-primary/20 sm:size-12"><Sparkles className="size-5 sm:size-6" /></span><div className="min-w-0"><p className="truncate text-[10px] font-bold uppercase tracking-[.16em] text-primary sm:text-[11px]">Cresco workspace</p><p className="mt-0.5 truncate font-display text-base font-extrabold sm:text-lg">Your business pulse</p></div></div>
              <span className="shrink-0 rounded-full bg-success-container px-2.5 py-1.5 text-[10px] font-bold text-on-success-container sm:px-3 sm:text-[11px]">One clear view</span>
            </div>
            <div className="mt-4 grid grid-cols-[1.15fr_.85fr] gap-3 sm:mt-5 sm:gap-4">
              <div className="relative flex min-h-[205px] flex-col overflow-hidden rounded-2xl bg-gradient-to-br from-primary via-[#155779] to-[#455e91] p-4 text-white sm:min-h-[250px] sm:p-5"><div className="pointer-events-none absolute -right-12 -top-16 size-40 rounded-full border-[24px] border-white/5" /><div className="relative flex items-center justify-between gap-2"><p className="text-[10px] font-bold uppercase tracking-[.15em] text-white/70 sm:text-[11px]">Sales activity</p><BarChart3 className="size-4 text-white/70" /></div><p className="relative mt-3 font-display text-lg font-extrabold leading-tight sm:text-xl">See what’s moving</p><p className="relative mt-1 text-[11px] leading-4 text-white/70 sm:text-xs">Keep daily activity in view.</p><div className="mt-auto pt-5"><div className="flex h-[72px] items-end gap-1.5 sm:h-[88px] sm:gap-2" aria-hidden>{[35,52,42,68,48,78,57,92,71,100,75,88].map((height,index)=><span key={index} className="hero-bar flex-1 rounded-t-md bg-gradient-to-t from-white/25 to-white/75" style={{height:`${height}%`,animationDelay:`${index*45}ms`}} />)}</div><div className="mt-2 flex justify-between border-t border-white/15 pt-2 text-[9px] font-medium text-white/55 sm:text-[10px]"><span>Activity</span><span>Orders</span><span>Expenses</span></div></div></div>
              <div className="grid min-w-0 gap-3 sm:gap-4"><div className="flex min-h-[96px] flex-col justify-between rounded-2xl bg-gradient-to-br from-[#e4f1fa] to-surface-container-low p-3.5 sm:min-h-[117px] sm:p-4"><div className="flex items-center justify-between gap-2"><span className="flex size-8 items-center justify-center rounded-xl bg-primary/10 text-primary sm:size-9"><Boxes className="size-4 sm:size-5" /></span><span className="size-2 rounded-full bg-success" /></div><div><p className="font-display text-sm font-extrabold sm:text-base">Stock</p><p className="mt-0.5 text-[10px] leading-4 text-on-surface-variant sm:text-[11px]">Products &amp; purchases</p></div></div><div className="flex min-h-[96px] flex-col justify-between rounded-2xl bg-gradient-to-br from-secondary-container/80 to-[#f3f1fb] p-3.5 sm:min-h-[117px] sm:p-4"><div className="flex items-center justify-between gap-2"><span className="flex size-8 items-center justify-center rounded-xl bg-secondary/10 text-secondary sm:size-9"><FileCheck2 className="size-4 sm:size-5" /></span><span className="size-2 rounded-full bg-secondary" /></div><div><p className="font-display text-sm font-extrabold sm:text-base">Records</p><p className="mt-0.5 text-[10px] leading-4 text-on-surface-variant sm:text-[11px]">Ready for review</p></div></div></div>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl border border-outline-variant/40 bg-background px-3 py-3 sm:mt-4 sm:px-4"><div className="flex min-w-0 items-center gap-2.5"><span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-success-container text-success"><ShieldCheck className="size-4" /></span><div className="min-w-0"><p className="truncate text-xs font-bold sm:text-sm">Built for your business workflow</p><p className="mt-0.5 truncate text-[10px] text-on-surface-variant sm:text-[11px]">Sales · Stock · GST records</p></div></div><Check className="size-4 shrink-0 text-success" /></div>
          </div>
        </div>
      </section>

      <section id="benefits" className="border-y border-outline-variant/40 bg-surface-container-lowest/80 px-6 py-16 sm:py-20 lg:px-10"><div className="mx-auto max-w-[1600px]"><div className="mx-auto max-w-2xl text-center"><p className="text-xs font-bold uppercase tracking-[.18em] text-primary">Made for the work behind every order</p><h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">A little more clarity in every part of your business</h2><p className="mt-4 text-base leading-7 text-on-surface-variant">When important details are easier to find, you can spend more attention on serving customers and growing your business.</p></div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{benefits.map(({icon:Icon,title,text},index)=><article key={title} className="group rounded-2xl border border-outline-variant/50 bg-background p-5 transition duration-300 hover:-translate-y-1 hover:border-primary/25 hover:shadow-xl hover:shadow-primary/5 sm:p-6"><span className={`flex size-11 items-center justify-center rounded-xl ${index%2?"bg-secondary-container/60 text-secondary":"bg-primary/8 text-primary"}`}><Icon className="size-5" /></span><h3 className="mt-5 font-display text-lg font-bold">{title}</h3><p className="mt-2 text-sm leading-6 text-on-surface-variant">{text}</p><ChevronRight className="mt-4 size-4 text-primary opacity-0 transition group-hover:translate-x-1 group-hover:opacity-100" /></article>)}</div>
      </div></section>

      <section id="how-it-works" className="relative overflow-hidden px-6 py-16 sm:py-20 lg:px-10"><div className="absolute -right-32 top-12 size-96 rounded-full bg-secondary-container/40 blur-[100px]" /><div className="relative mx-auto max-w-[1600px]"><div className="grid gap-10 lg:grid-cols-[.8fr_1.2fr] lg:items-end"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-primary">Easy to get started</p><h2 className="mt-3 max-w-lg font-display text-3xl font-extrabold tracking-tight sm:text-4xl">From signup to a more organised workday</h2></div><p className="max-w-xl text-base leading-7 text-on-surface-variant lg:justify-self-end">Start with your business profile, then build a useful record of what is happening as you go.</p></div><div className="mt-10 grid gap-4 md:grid-cols-3">{steps.map(({number,title,text},index)=><article key={number} className="relative rounded-2xl border border-outline-variant/50 bg-surface-container-lowest p-6 shadow-sm"><div className="flex items-center justify-between"><span className="font-mono text-sm font-bold tracking-widest text-primary">{number}</span>{index<steps.length-1?<ArrowRight className="hidden size-4 text-outline md:block" />:<Check className="size-4 text-success" />}</div><h3 className="mt-8 font-display text-xl font-bold">{title}</h3><p className="mt-2 text-sm leading-6 text-on-surface-variant">{text}</p></article>)}</div><div className="mt-7 flex justify-center"><a href="#our-direction" className="inline-flex items-center gap-2 text-sm font-bold text-primary hover:underline">See what Cresco is building toward <ArrowDown className="size-4" /></a></div></div></section>

      <section className="border-y border-outline-variant/40 bg-gradient-to-br from-primary to-[#263f70] px-6 py-16 text-on-primary sm:py-20 lg:px-10"><div className="mx-auto grid max-w-[1600px] gap-8 lg:grid-cols-[.8fr_1.2fr] lg:items-center"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-white/65">A product promise</p><h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Built around the questions business owners ask every day.</h2><p className="mt-4 text-sm leading-6 text-white/70">This is Cresco’s product promise, not a customer review. We’ll share verified customer stories as business owners choose to share them.</p></div><blockquote className="rounded-3xl border border-white/15 bg-white/10 p-6 backdrop-blur sm:p-9"><Sparkles className="size-6 text-[#c9c4ff]" /><p className="mt-5 font-display text-xl font-semibold leading-8 sm:text-2xl">“What came in? What went out? What needs my attention next? Your business workspace should help you find those answers without hunting through scattered records.”</p><footer className="mt-6 text-sm font-bold text-white/70">The clarity Cresco is designed to support</footer></blockquote></div></section>

      <section className="px-6 py-16 sm:py-20 lg:px-10"><div className="mx-auto max-w-[1600px]"><div className="mx-auto max-w-2xl text-center"><p className="text-xs font-bold uppercase tracking-[.18em] text-primary">One place to work from</p><h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Why bring your workflow to Cresco?</h2><p className="mt-4 text-base leading-7 text-on-surface-variant">Spreadsheets and separate tools can be useful. Cresco is being built to connect the everyday records a growing seller needs to review.</p></div><div className="mt-10 overflow-hidden rounded-3xl border border-outline-variant/60 bg-surface-container-lowest shadow-lg shadow-primary/5"><div className="grid bg-surface-container-low px-5 py-4 text-xs font-bold uppercase tracking-wider text-on-surface-variant sm:grid-cols-[1fr_1fr_1fr]"><span>What you need</span><span className="hidden sm:block">Scattered workflow</span><span className="text-primary">Cresco workspace</span></div>{[["Sales and expenses","Separate sheets and files","A shared business ledger"],["Products and purchases","Stock tracked in another place","Product and purchase records together"],["GST support","Details gathered when needed","Sales documents organised for review"],["Team collaboration","Access managed across tools","Business roles for Owner, Staff and CA"]].map(([need,scattered,cresco])=><div key={need} className="grid gap-1 border-t border-outline-variant/40 px-5 py-4 sm:grid-cols-[1fr_1fr_1fr] sm:gap-4"><span className="font-bold">{need}</span><span className="text-sm text-on-surface-variant">{scattered}</span><span className="flex items-center gap-2 text-sm font-semibold text-primary"><Check className="size-4 shrink-0" />{cresco}</span></div>)}</div><p className="mt-3 text-center text-xs text-on-surface-variant">Available features depend on your workspace and setup.</p></div></section>

      <section id="our-direction" className="border-y border-outline-variant/40 bg-surface-container-lowest/80 px-6 py-16 sm:py-20 lg:px-10"><div className="mx-auto max-w-[1600px]"><div className="grid gap-10 lg:grid-cols-[.8fr_1.2fr] lg:items-end"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-secondary">Our future goal</p><h2 className="mt-3 max-w-lg font-display text-3xl font-extrabold tracking-tight sm:text-4xl">A more connected operating space for growing sellers.</h2></div><p className="max-w-xl text-base leading-7 text-on-surface-variant lg:justify-self-end">We want Cresco to help independent businesses move from keeping records to understanding them, with practical tools that grow alongside their needs.</p></div><div className="mt-9 grid gap-4 md:grid-cols-3">{goals.map(({icon:Icon,title,text})=><article key={title} className="rounded-2xl border border-outline-variant/50 bg-background p-6"><span className="flex size-11 items-center justify-center rounded-xl bg-secondary-container/60 text-secondary"><Icon className="size-5" /></span><h3 className="mt-5 font-display text-lg font-bold">{title}</h3><p className="mt-2 text-sm leading-6 text-on-surface-variant">{text}</p><span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-surface-container-low px-3 py-1 text-[11px] font-bold text-on-surface-variant">Planned direction</span></article>)}</div></div></section>

      <section className="px-6 py-16 sm:py-20 lg:px-10"><div className="mx-auto flex max-w-[1600px] flex-col items-start justify-between gap-7 rounded-3xl bg-gradient-to-r from-primary to-[#315c83] p-7 text-on-primary shadow-xl shadow-primary/15 sm:p-10 lg:flex-row lg:items-center"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-white/65">A clearer next step starts here</p><h2 className="mt-3 max-w-2xl font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Bring your business records into focus.</h2><p className="mt-3 max-w-xl text-sm leading-6 text-white/75">Create your account and set up a workspace around the way your business operates.</p></div><div className="flex shrink-0 flex-wrap gap-3"><Link href={accountHref} className="group inline-flex h-12 items-center gap-2 rounded-full bg-white px-5 text-sm font-bold text-primary transition hover:-translate-y-0.5 hover:bg-white/90">{accountLabel}<ArrowRight className="size-4 transition-transform group-hover:translate-x-1" /></Link>{!signedIn?<Link href="/auth/login" className="inline-flex h-12 items-center rounded-full border border-white/30 px-5 text-sm font-bold text-white transition hover:bg-white/10">Sign in</Link>:null}</div></div></section>
      <footer className="border-t border-outline-variant/40 bg-surface-container-lowest/70"><div className="mx-auto flex max-w-[1600px] flex-col gap-3 px-6 py-7 text-xs text-on-surface-variant sm:flex-row sm:items-center sm:justify-between lg:px-10"><div><p className="font-display text-sm font-extrabold text-primary">CRESCO<span className="text-secondary">.</span></p><p className="mt-1">Business records for clearer decisions.</p></div><div className="flex gap-5"><a href="#benefits" className="hover:text-primary">Benefits</a><a href="#how-it-works" className="hover:text-primary">How it works</a><Link href="/auth/login" className="hover:text-primary">Sign in</Link></div><span ref={yearRef}>© Cresco Business Ledger</span></div></footer>
    </main>
  );
}
