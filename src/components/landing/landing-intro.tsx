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
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const introTimer = window.setTimeout(finishIntro, reducedMotion ? 0 : 2700);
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
          <div className="landing-intro-carbon" aria-hidden="true" />
          <div className="landing-intro-glow" aria-hidden="true" />
          <div className="landing-intro-center">
            <div className="landing-intro-mark" aria-hidden="true">
              <span className="landing-intro-ring landing-intro-ring-one" />
              <span className="landing-intro-ring landing-intro-ring-two" />
              <span className="landing-intro-ring landing-intro-ring-three" />
              <BrandLogo variant="dark" fill className="landing-intro-logo" />
              <i className="landing-intro-node landing-intro-node-one" />
              <i className="landing-intro-node landing-intro-node-two" />
              <i className="landing-intro-node landing-intro-node-three" />
            </div>
            <h1 className="landing-intro-title">Cresco Brain</h1>
            <span className="landing-intro-rule" aria-hidden="true" />
          </div>
          <button className="landing-intro-skip" type="button" onClick={finishIntro}>
            Skip intro <span aria-hidden="true">↗</span>
          </button>
        </div>
      ) : null}
    </>
  );
}
