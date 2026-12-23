"use client";

import { useEffect } from "react";

export default function LandingEffects() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".landing");
    const rail = root?.querySelector<HTMLElement>("[data-hero-rail]");
    const frame = root?.querySelector<HTMLElement>("[data-hero-frame]");
    const tabs = Array.from(root?.querySelectorAll<HTMLButtonElement>("[data-story-tab]") ?? []);
    const panels = Array.from(root?.querySelectorAll<HTMLElement>("[data-story-panel]") ?? []);
    const zoomSections = Array.from(root?.querySelectorAll<HTMLElement>(".landing-section, .landing-final, .landing-footer") ?? []);
    if (!root) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const compact = window.matchMedia("(max-width: 767px)");
    let frameTick = 0;
    const updateZoomSections = () => {
      if (reducedMotion.matches || compact.matches) {
        zoomSections.forEach((section) => section.style.setProperty("--section-scroll-scale", "1"));
        return;
      }
      const viewportCenter = window.innerHeight / 2;
      zoomSections.forEach((section) => {
        const rect = section.getBoundingClientRect();
        const sectionCenter = rect.top + rect.height / 2;
        const travel = Math.max(1, (window.innerHeight + rect.height) / 2);
        const distance = Math.min(1, Math.abs(sectionCenter - viewportCenter) / travel);
        const scale = 1 - distance * 0.1;
        section.style.setProperty("--section-scroll-scale", scale.toFixed(4));
      });
    };
    const updateFrame = () => {
      if (rail && frame && !reducedMotion.matches && !compact.matches) {
        const rect = rail.getBoundingClientRect();
        const range = Math.max(1, rail.offsetHeight - window.innerHeight);
        const progress = Math.max(0, Math.min(1, -rect.top / range));
        frame.style.setProperty("--hero-progress", String(progress));
      }
      updateZoomSections();
    };
    const onScroll = () => {
      if (frameTick) return;
      frameTick = window.requestAnimationFrame(() => {
        updateFrame();
        frameTick = 0;
      });
    };
    updateFrame();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", updateFrame);

    const revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.16 });
    root.querySelectorAll("[data-reveal]").forEach((element) => revealObserver.observe(element));

    const setStory = (index: number) => {
      tabs.forEach((tab, tabIndex) => tab.setAttribute("aria-selected", tabIndex === index ? "true" : "false"));
      panels.forEach((panel, panelIndex) => {
        panel.classList.toggle("is-active", panelIndex === index);
        panel.setAttribute("aria-hidden", panelIndex === index ? "false" : "true");
      });
    };
    const onTabClick = (event: Event) => {
      const tab = event.currentTarget as HTMLButtonElement;
      const index = Number(tab.dataset.storyTab);
      setStory(index);
    };
    tabs.forEach((tab) => tab.addEventListener("click", onTabClick));
    const onTabKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      const current = tabs.indexOf(event.target as HTMLButtonElement);
      if (current < 0) return;
      event.preventDefault();
      const next = (current + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
      tabs[next]?.focus();
      setStory(next);
    };
    tabs.forEach((tab) => tab.addEventListener("keydown", onTabKeyDown));

    const syncMotion = () => {
      if (reducedMotion.matches || compact.matches) frame?.style.setProperty("--hero-progress", "1");
      else updateFrame();
      updateZoomSections();
    };
    reducedMotion.addEventListener("change", syncMotion);
    compact.addEventListener("change", syncMotion);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", updateFrame);
      reducedMotion.removeEventListener("change", syncMotion);
      compact.removeEventListener("change", syncMotion);
      if (frameTick) window.cancelAnimationFrame(frameTick);
      revealObserver.disconnect();
      tabs.forEach((tab) => tab.removeEventListener("click", onTabClick));
      tabs.forEach((tab) => tab.removeEventListener("keydown", onTabKeyDown));
    };
  }, []);

  return null;
}
