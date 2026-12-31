"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import BrandLogo from "@/components/brand-logo";

export default function LandingIntro({ children }: { children: ReactNode }) {
  const [showIntro, setShowIntro] = useState(true);
  const [isLeaving, setIsLeaving] = useState(false);

  const finishIntro = useCallback(() => {
    setIsLeaving(true);
  }, []);

  useEffect(() => {
    // Reduced-motion users still get the intro's static title card; only its
    // movement is disabled by CSS. Do not dismiss it on the first frame.
    const introTimer = window.setTimeout(finishIntro, 2700);
    return () => window.clearTimeout(introTimer);
  }, [finishIntro]);

  useEffect(() => {
    if (!isLeaving) return;
    const removeTimer = window.setTimeout(() => setShowIntro(false), 550);
    return () => window.clearTimeout(removeTimer);
  }, [isLeaving]);

  return (
    <>
      <div
        className={`landing-intro-content${showIntro && !isLeaving ? " is-hidden" : ""}`}
        aria-hidden={showIntro && !isLeaving ? true : undefined}
      >
        {children}
      </div>
      {showIntro ? (
        <div
          className={`landing-intro${isLeaving ? " is-leaving" : ""}`}
          role="status"
          aria-label="Cresco Brain"
        >
          <div className="landing-intro-grid" aria-hidden="true" />
          <div className="landing-intro-glow" aria-hidden="true" />
          <div className="landing-intro-center">
            <div className="landing-intro-logo-frame">
              <BrandLogo variant="dark" fill className="landing-intro-logo" />
            </div>
            <h1 className="landing-intro-title"><span>Cresco</span> <span>Brain</span></h1>
            <span className="landing-intro-rule" aria-hidden="true" />
            <p className="landing-intro-credit">
              <strong>Developed by Khyruddin Hashanulla</strong>
              <span>Software Engineer <i aria-hidden="true">·</i> Founder of Cresco India</span>
            </p>
          </div>
          <button className="landing-intro-skip" type="button" onClick={finishIntro}>
            Skip intro <span aria-hidden="true">↗</span>
          </button>
        </div>
      ) : null}
    </>
  );
}
