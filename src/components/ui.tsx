import type { LucideIcon } from "lucide-react";
import { LockKeyhole } from "lucide-react";
import { cn } from "@/lib/cn";

export function Card({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-xl border border-outline-variant bg-surface-container-lowest",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function CardHeader({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 border-b border-outline-variant px-5 py-4 sm:flex-row sm:items-start sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0">
        <h2 className="font-display text-[16px] font-semibold leading-6 text-on-surface">
          {title}
        </h2>
        {description ? (
          <p className="mt-0.5 text-[12px] leading-[18px] text-on-surface-variant">
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

const badgeTones = {
  neutral: "bg-surface-container-low text-on-surface-variant",
  primary: "bg-[#d7eaff] text-[#003352]",
  secondary: "bg-secondary-container text-on-secondary-container",
  success: "bg-success-container text-on-success-container",
  warning: "bg-warning-container text-on-warning-container",
  error: "bg-error-container text-on-error-container",
};

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  tone?: keyof typeof badgeTones;
  className?: string;
}) {
  return (
    <span
      data-tone={tone}
      className={cn(
        "inline-flex w-fit items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold leading-4 tracking-[0.3px]",
        badgeTones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

const statTones = {
  primary: "text-primary",
  success: "text-success",
  warning: "text-warning",
  error: "text-error",
  neutral: "text-on-surface",
};

export function StatCard({
  label,
  value,
  detail,
  icon: Icon,
  tone = "neutral",
}: {
  label: string;
  value: string;
  detail: string;
  icon: LucideIcon;
  tone?: keyof typeof statTones;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] leading-[18px] text-on-surface-variant">
          {label}
        </span>
        <span className="stat-card-icon flex size-8 items-center justify-center rounded-lg bg-surface-container-low text-primary">
          <Icon className="size-4" aria-hidden />
        </span>
      </div>
      <p
        className={cn(
          "mt-2 font-display text-[22px] font-bold leading-7 tracking-[-0.15px] tabular-nums",
          statTones[tone],
        )}
      >
        {value}
      </p>
      <p className="mt-1 text-[12px] leading-[18px] text-on-surface-variant">
        {detail}
      </p>
    </Card>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="cresco-page-header flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
      <div className="min-w-0">
        {eyebrow ? (
          <p className="mb-1 font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-primary">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="cresco-page-title font-display text-[28px] font-bold leading-9 tracking-[-0.25px] text-on-surface">
          {title}
        </h1>
        <p className="cresco-page-description mt-1 max-w-2xl text-[14px] leading-5 text-on-surface-variant">
          {description}
        </p>
      </div>
      {actions ? <div className="flex min-w-0 flex-wrap gap-2 xl:justify-end">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <span className="flex size-11 items-center justify-center rounded-full bg-surface-container-low text-primary">
        <Icon className="size-5" aria-hidden />
      </span>
      <h3 className="font-display text-[16px] font-semibold text-on-surface">{title}</h3>
      <p className="max-w-md text-[13px] leading-5 text-on-surface-variant">{description}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function Input({
  id,
  className: inputClassProp,
  placeholder,
  type,
  value,
  onChange,
  readOnly,
  disabled,
  ...rest
}: {
  id: string;
  className?: string;
  placeholder?: string;
  type?: string;
  value: string;
  onChange?: (event: React.ChangeEvent<HTMLInputElement>) => void;
  readOnly?: boolean;
  disabled?: boolean;
  [key: string]: unknown;
}) {
  const htmlClass = inputClassProp || inputClass;
  return (
    <input
      id={id}
      type={type || "text"}
      className={htmlClass}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      readOnly={readOnly}
      disabled={disabled}
      {...rest}
    />
  );
}

export function Label({
  className: labelClassProp,
  htmlFor,
  ...rest
}: {
  className?: string;
  htmlFor: string;
  [key: string]: unknown;
}) {
  const htmlClass = labelClassProp || labelClass;
  return (
    <label className={htmlClass} htmlFor={htmlFor} {...rest}>
    </label>
  );
}

export function AccessDenied({ role }: { role: string }) {
  return (
    <Card className="mx-auto max-w-xl p-8 text-center">
      <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-warning-container text-on-warning-container">
        <LockKeyhole className="size-5" aria-hidden />
      </span>
      <h1 className="mt-4 font-display text-[22px] font-bold text-on-surface">
        This view is restricted
      </h1>
      <p className="mt-2 text-[14px] leading-5 text-on-surface-variant">
        The current demo role is <strong>{role}</strong>. This section is not available
        for that role. Use the role switcher to choose a role that has access.
        Restricted access is part of the permission model, not a missing page.
      </p>
    </Card>
  );
}

export const inputClass =
  "h-10 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-[14px] text-on-surface shadow-none outline-none transition-colors placeholder:text-outline hover:border-outline focus:border-primary-container";

export const labelClass =
  "mb-1.5 block text-[11px] font-bold uppercase tracking-[0.3px] text-on-surface-variant";

export const primaryButtonClass =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-[14px] font-bold text-black transition-colors hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50";

export const secondaryButtonClass =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#a3d94f] bg-primary px-4 text-[14px] font-bold text-black transition-colors hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50";

export const dangerButtonClass =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-error-container bg-error-container px-4 text-[14px] font-bold text-on-error-container transition-colors hover:bg-[#ffc9c4]";
