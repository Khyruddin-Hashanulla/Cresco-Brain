"use client";

import { X } from "lucide-react";
import { useEffect } from "react";
import { cn } from "@/lib/cn";

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  wide,
  panelClassName,
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
  panelClassName?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open) return null;
  const isActionsDialog = panelClassName === "sales-actions-modal";
  const isThemedWorkspaceDialog = panelClassName === "sales-app-modal" || panelClassName === "purchase-app-modal" || panelClassName === "products-app-modal" || panelClassName === "expenses-app-modal" || isActionsDialog;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-on-surface/40 p-0 sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "max-h-[92vh] w-full overflow-y-auto rounded-t-xl border border-outline-variant bg-surface-container-lowest shadow-[0_12px_32px_rgba(25,27,35,0.12)] sm:rounded-xl",
          wide ? "sm:max-w-3xl" : "sm:max-w-lg",
          panelClassName,
        )}
        style={isThemedWorkspaceDialog ? {
          backgroundColor: isActionsDialog ? "#244832" : "#102318",
          opacity: 1,
          backgroundImage: "none",
          borderColor: "rgba(190, 220, 199, .2)",
          color: "#edf4e9",
          backdropFilter: "none",
          WebkitBackdropFilter: "none",
        } : undefined}
      >
        <div
          className={cn(
            "flex items-start justify-between gap-3 border-b border-outline-variant px-5 py-4",
            isThemedWorkspaceDialog ? "" : "bg-surface-container-lowest",
          )}
          style={isThemedWorkspaceDialog ? { backgroundColor: isActionsDialog ? "#244832" : "#102318", opacity: 1, backgroundImage: "none", borderColor: "rgba(190, 220, 199, .16)" } : undefined}
        >
          <div>
            <h2 className="font-display text-[16px] font-semibold text-on-surface">
              {title}
            </h2>
            {description ? (
              <p className="mt-0.5 text-[12px] leading-5 text-on-surface-variant">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex size-8 shrink-0 items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container-low"
            style={isThemedWorkspaceDialog ? { color: "#cfe3d2", backgroundColor: "transparent" } : undefined}
            aria-label="Close dialog"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className={isActionsDialog ? "sales-actions-modal-content p-5" : "p-5"} style={isActionsDialog ? { backgroundColor: "#244832", opacity: 1, backgroundImage: "none" } : undefined}>{children}</div>
      </div>
    </div>
  );
}
