import type { Role } from "./types";

export type Permission =
  | "view:dashboard"
  | "view:sales"
  | "manage:sales"
  | "view:purchases"
  | "manage:purchases"
  | "view:products"
  | "manage:products"
  | "view:calculator"
  | "view:expenses"
  | "manage:expenses"
  | "view:imports"
  | "manage:imports"
  | "view:ca"
  | "view:settings"
  | "manage:settings"
  | "view:audit"
  | "view:notifications";

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  staff: "Staff",
  ca: "CA reviewer",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  owner: "Full workspace access, including P&L, imports, CA pack and settings.",
  staff: "Daily sales, purchases, stock and expenses only. No P&L or CA pack.",
  ca: "Read-only access to books, GST summaries and the draft CA pack.",
};

const PERMISSIONS: Record<Role, Permission[]> = {
  owner: [
    "view:dashboard",
    "view:sales",
    "manage:sales",
    "view:purchases",
    "manage:purchases",
    "view:products",
    "manage:products",
    "view:calculator",
    "view:expenses",
    "manage:expenses",
    "view:imports",
    "manage:imports",
    "view:ca",
    "view:settings",
    "manage:settings",
    "view:audit",
    "view:notifications",
  ],
  staff: [
    "view:sales",
    "manage:sales",
    "view:purchases",
    "manage:purchases",
    "view:products",
    "manage:products",
    "view:expenses",
    "manage:expenses",
    "view:notifications",
  ],
  ca: [
    "view:dashboard",
    "view:sales",
    "view:purchases",
    "view:products",
    "view:expenses",
    "view:ca",
    "view:notifications",
  ],
};

export function can(role: Role, permission: Permission) {
  return PERMISSIONS[role].includes(permission);
}

export function isReadOnly(role: Role) {
  return role === "ca";
}
