import type { Metadata } from "next";
import "./globals.css";
import { DemoProvider } from "@/components/demo-provider";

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
    >
      <body className="min-h-full bg-background font-body text-on-surface">
        <DemoProvider>{children}</DemoProvider>
      </body>
    </html>
  );
}
