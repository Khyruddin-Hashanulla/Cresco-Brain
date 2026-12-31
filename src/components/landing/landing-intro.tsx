"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Play, X } from "lucide-react";
import BrandLogo from "@/components/brand-logo";

export default function LandingIntro({ children }: { children: ReactNode }) {
  const [showIntro, setShowIntro] = useState(true);
  const [isLeaving, setIsLeaving] = useState(false);
  const [showVideoInvite, setShowVideoInvite] = useState(false);
  const [isVideoReady, setIsVideoReady] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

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
    const removeTimer = window.setTimeout(() => {
      setShowIntro(false);
      setShowVideoInvite(window.localStorage.getItem("cresco-overview-video-choice") !== "dismissed" &&
        window.localStorage.getItem("cresco-overview-video-choice") !== "watched");
    }, 550);
    return () => window.clearTimeout(removeTimer);
  }, [isLeaving]);

  useEffect(() => {
    const openVideo = () => {
      setIsVideoReady(false);
      setShowVideoInvite(true);
    };
    window.addEventListener("cresco:watch-overview", openVideo);
    return () => window.removeEventListener("cresco:watch-overview", openVideo);
  }, []);

  const dismissVideoInvite = () => {
    videoRef.current?.pause();
    window.localStorage.setItem("cresco-overview-video-choice", "dismissed");
    setShowVideoInvite(false);
    setIsVideoReady(false);
  };

  const playOverview = async () => {
    setIsVideoReady(true);
    window.localStorage.setItem("cresco-overview-video-choice", "watched");
    try {
      await videoRef.current?.play();
    } catch {
      videoRef.current?.focus();
    }
  };

  useEffect(() => {
    if (!showVideoInvite) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismissVideoInvite();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [showVideoInvite]);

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
      {showVideoInvite ? (
        <div className="landing-video-layer" onClick={dismissVideoInvite}>
          <section className="landing-video-card" role="dialog" aria-modal="true" aria-labelledby="landing-video-title" onClick={(event) => event.stopPropagation()}>
            <button className="landing-video-close" type="button" aria-label="Close overview video" onClick={dismissVideoInvite}><X size={20} /></button>
            <div className="landing-video-copy">
              <p className="landing-eyebrow">A QUICK LOOK AT CRESCO BRAIN</p>
              <h2 id="landing-video-title">See how your business records work together.</h2>
              <p>Watch a short overview of the tools that help keep sales, stock, purchases and expenses in view.</p>
            </div>
            <div className={`landing-video-frame${isVideoReady ? " is-playing" : ""}`}>
              <video ref={videoRef} src="/videos/cresco-brain-overview.mp4" controls={isVideoReady} playsInline preload="none" aria-label="Cresco Brain business overview" onPlay={() => window.localStorage.setItem("cresco-overview-video-choice", "watched")} />
              {!isVideoReady ? <button className="landing-video-play" type="button" onClick={() => void playOverview()} aria-label="Play Cresco Brain overview video"><span><Play size={22} fill="currentColor" /></span><b>Play overview</b><small>30 seconds · Sound on</small></button> : null}
            </div>
            <div className="landing-video-footer"><span>Playback starts when you choose Play.</span><button type="button" onClick={dismissVideoInvite}>Not now</button></div>
          </section>
        </div>
      ) : null}
    </>
  );
}
