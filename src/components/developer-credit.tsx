"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react";

export default function DeveloperCredit() {
  const [collapsed, setCollapsed] = useState(false);
  const creditRef = useRef<HTMLAsideElement>(null);

  useLayoutEffect(() => {
    const element = creditRef.current;
    if (!element) return;

    const updateOpenWidth = () => {
      if (element.dataset.collapsed === "true") return;
      element.style.setProperty("--developer-credit-open-width", `${element.offsetWidth}px`);
    };

    updateOpenWidth();
    window.addEventListener("resize", updateOpenWidth);
    return () => window.removeEventListener("resize", updateOpenWidth);
  }, []);

  return (
    <aside
      ref={creditRef}
      className="developer-credit"
      data-collapsed={collapsed}
      aria-label="Cresco Brain developer credit"
      onClick={() => { if (collapsed) setCollapsed(false); }}
    >
      <span className="developer-credit-pulse" aria-hidden="true" />
      <span className="developer-credit-copy" aria-hidden={collapsed}>
        <strong>Developed by Khyruddin Hashanulla</strong>
        <span>Software Engineer <i aria-hidden="true">·</i> Founder of Cresco India</span>
      </span>
      <button
        type="button"
        className={`developer-credit-toggle${collapsed ? " is-collapsed" : ""}`}
        aria-label={collapsed ? "Show developer credit" : "Hide developer credit"}
        title={collapsed ? "Show developer credit" : "Hide developer credit"}
        onClick={(event) => {
          event.stopPropagation();
          setCollapsed((value) => !value);
        }}
      >
        {collapsed ? <Sparkles size={17} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
      </button>
    </aside>
  );
}
