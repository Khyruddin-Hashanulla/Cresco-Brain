import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import "./light-surfaces.css";
import { DemoProvider } from "@/components/demo-provider";
import { PublicThemeToggle } from "@/components/theme-toggle";
import DeveloperCredit from "@/components/developer-credit";

export const metadata: Metadata = {
  title: "Cresco Brain",
  description:
    "A calm, auditable seller ledger for Ecommerce: sales, GST, stock, imports and draft CA handoff.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
      suppressHydrationWarning
    >
      <head><script dangerouslySetInnerHTML={{ __html: `try{document.documentElement.dataset.theme=localStorage.getItem('cresco-theme')==='light'?'light':'dark'}catch(e){document.documentElement.dataset.theme='dark'}` }} /></head>
      <body className="min-h-full bg-background font-body text-on-surface">
        <DemoProvider>{children}<DeveloperCredit /><Suspense fallback={null}><PublicThemeToggle /></Suspense></DemoProvider>
      </body>
    </html>
  );
}
