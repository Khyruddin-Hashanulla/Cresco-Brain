"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import type { Session } from "@supabase/supabase-js";
import { ArrowRight, Menu, X } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isDemoMode } from "@/lib/supabase/config";
import { signedInDestination } from "@/lib/auth-destination";
import BrandLogo from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";

type Destination = { signedIn: boolean; href: string; ready: boolean };
const LandingSessionContext = createContext<Destination>({ signedIn: false, href: "/dashboard", ready: false });

export function LandingSessionProvider({ children }: { children: ReactNode }) {
  const [destination, setDestination] = useState<Destination>(() => ({
    signedIn: false,
    href: "/dashboard",
    ready: isDemoMode(),
  }));

  useEffect(() => {
    if (isDemoMode()) return;

    const supabase = createSupabaseBrowserClient();
    let active = true;
    const applySession = async (session: Session | null) => {
      let href = "/dashboard";
      if (session) {
        try {
          href = await signedInDestination(supabase, session.user);
        } catch {
          href = "/dashboard";
        }
      }
      if (active) setDestination({ signedIn: Boolean(session), href, ready: true });
    };

    void supabase.auth.getSession().then(({ data }) => applySession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      void applySession(session);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  return <LandingSessionContext.Provider value={destination}>{children}</LandingSessionContext.Provider>;
}

export function LandingPrimaryAction() {
  const destination = useContext(LandingSessionContext);
  if (!destination.ready) return <span className="landing-action-loading" aria-hidden="true" />;
  return (
    <Link className="landing-button landing-button-primary" href={destination.signedIn ? destination.href : "/auth/signup"}>
      {destination.signedIn ? "Open workspace" : "Create your workspace"}<ArrowRight size={17} />
    </Link>
  );
}

export default function LandingNav() {
  const destination = useContext(LandingSessionContext);
  const [menuOpen, setMenuOpen] = useState(false);
  const actionHref = destination.signedIn ? destination.href : "/auth/signup";
  const actionLabel = destination.signedIn ? "Open workspace" : "Get started";
  const openOverview = () => {
    window.dispatchEvent(new Event("cresco:watch-overview"));
    setMenuOpen(false);
  };

  return (
    <header className="landing-nav-wrap">
      <div className="landing-nav">
        <Link className="landing-brand" href="/" aria-label="Cresco Brain home">
          <span className="landing-brand-mark" aria-hidden="true"><BrandLogo variant="dark" height={32} /></span>
          <span>Cresco<span className="landing-brand-brain"> Brain</span></span>
        </Link>
        <nav className="landing-nav-links" aria-label="Main navigation">
          <a href="#features">Features</a><a href="#how-it-works">How it works</a><a href="#for-your-ca">For your CA</a><a href="#faq">FAQs</a><button className="landing-video-nav-link" type="button" onClick={openOverview}>Watch overview</button>
        </nav>
        <div className="landing-nav-actions">
          {destination.ready ? <>
            <Link className="landing-nav-login" href={destination.signedIn ? destination.href : "/auth/login"}>{destination.signedIn ? "Workspace" : "Sign in"}</Link>
            <Link className="landing-nav-cta" href={actionHref}>{actionLabel}<ArrowRight size={15} /></Link>
          </> : <span className="landing-nav-loading" aria-hidden="true" />}
        </div>
        <button className="landing-menu-toggle" type="button" aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"} aria-expanded={menuOpen} aria-controls="landing-mobile-nav" onClick={() => setMenuOpen((open) => !open)}>{menuOpen ? <X size={21} /> : <Menu size={21} />}</button>
      </div>
      <div className={`landing-mobile-nav${menuOpen ? " is-open" : ""}`} id="landing-mobile-nav" hidden={!menuOpen}>
        <nav aria-label="Mobile navigation" onClick={(event) => { if ((event.target as HTMLElement).closest("a")) setMenuOpen(false); }}><a href="#features">Features</a><a href="#how-it-works">How it works</a><a href="#for-your-ca">For your CA</a><a href="#faq">FAQs</a><button className="landing-video-nav-link is-mobile" type="button" onClick={openOverview}>Watch overview</button>
          {destination.ready && <><Link href={destination.signedIn ? destination.href : "/auth/login"}>{destination.signedIn ? "Open workspace" : "Sign in"}</Link><Link className="landing-mobile-cta" href={actionHref}>{actionLabel}<ArrowRight size={15} /></Link></>}
          <div className="landing-mobile-theme"><ThemeToggle /></div>
        </nav>
      </div>
    </header>
  );
}
