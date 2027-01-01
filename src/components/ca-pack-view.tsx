"use client";

import { useState } from "react";
import type { CaPackSection, CaPeriodMode } from "@/lib/ca-pack-period";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  FileText,
  LockKeyhole,
  ShieldCheck,
  FolderOpen,
  ChevronRight,
} from "lucide-react";
import { useDemo } from "@/components/demo-provider";
import {
  AccessDenied,
  Badge,
  Card,
  CardHeader,
  PageHeader,
  StatCard,
  secondaryButtonClass,
  primaryButtonClass,
} from "@/components/ui";
import {
  activityDates,
  buildGstSummary,
  computeDashboard,
  documentTotals,
  formatDate,
  formatINR,
  formatMonth,
  financialQuarterBounds,
  latestActivityMonth,
  monthBounds,
  purchaseGst,
  round2,
} from "@/lib/accounting";
import { downloadCsv, sanitizeFilename } from "@/lib/csv";
import { can, ROLE_LABELS } from "@/lib/permissions";
import { CaMonthPack } from "@/components/ca-month-pack";
import { Gstr2bReconciliation } from "@/components/gstr2b-reconciliation";
import { Gstr1DocumentSeries } from "@/components/gstr1-document-series";
import { Gstr1B2csDraft } from "@/components/gstr1-b2cs-draft";
import { Gstr1MarketplaceReview } from "@/components/gstr1-marketplace-review";
import { buildCaWorkingPaper } from "@/lib/ca-working-paper";
import { businessReadiness } from "@/lib/business-readiness";
import { BuyerReview } from "@/components/buyer-review";
import { CaCloseWorkflow } from "@/components/ca-close-workflow";


export default function CaPackView({ section, initialMode = "month", initialFrom = "", initialTo = "" }: {
  section: CaPackSection;
  initialMode?: CaPeriodMode;
  initialFrom?: string;
  initialTo?: string;
}) {
  const { state, recordAudit } = useDemo();
  const [documentPage, setDocumentPage] = useState(0);
  const [periodMode, setPeriodMode] = useState<CaPeriodMode>(initialMode);
  const [selectedMonth, setSelectedMonth] = useState(initialFrom.slice(0, 7));
  const [selectedQuarter, setSelectedQuarter] = useState(initialFrom.slice(0, 7));
  const [selectedYear, setSelectedYear] = useState(() => {
    if (!initialFrom) return "";
    const [year, month] = initialFrom.slice(0, 7).split("-").map(Number);
    return String(month >= 4 ? year : year - 1);
  });
  const [customFromMonth, setCustomFromMonth] = useState(initialFrom.slice(0, 7));
  const [customToMonth, setCustomToMonth] = useState(initialTo.slice(0, 7));

  if (!can(state.role, "view:ca")) {
    return <AccessDenied role={ROLE_LABELS[state.role]} />;
  }

  const activityMonths = activityDates(state).map((date) => date.slice(0, 7));
  const firstActivityMonth = activityMonths[0] ?? state.workspace.periodStart.slice(0, 7);
  const latestMonth = activityMonths[activityMonths.length - 1] ?? latestActivityMonth(state);
  const availableMonths: string[] = [];
  for (let month = firstActivityMonth; month <= latestMonth;) {
    availableMonths.push(month);
    const [year, monthNumber] = month.split("-").map(Number);
    const next = new Date(Date.UTC(year, monthNumber, 1));
    month = next.toISOString().slice(0, 7);
  }
  const quarterOptions = [...new Set(availableMonths
    .map((month) => financialQuarterBounds(month)?.from.slice(0, 7))
    .filter((month): month is string => Boolean(month)))].sort((a, b) => b.localeCompare(a));
  const yearOptions = [...new Set(availableMonths.map((month) => {
    const [year, monthNumber] = month.split("-").map(Number);
    return String(monthNumber >= 4 ? year : year - 1);
  }))].sort((a, b) => Number(b) - Number(a));
  const latestQuarterStart = financialQuarterBounds(latestMonth)?.from.slice(0, 7) ?? latestMonth;
  const latestFinancialYearStart = (() => {
    const [year, month] = latestMonth.split("-").map(Number);
    return String(month >= 4 ? year : year - 1);
  })();
  const month = selectedMonth || latestMonth;
  const quarterStart = selectedQuarter || latestQuarterStart;
  const yearStart = selectedYear || latestFinancialYearStart;
  let fromMonth = customFromMonth || latestMonth;
  const toMonth = customToMonth || latestMonth;
  if (fromMonth > toMonth) fromMonth = toMonth;

  let period: string;
  let from: string;
  let to: string;
  if (periodMode === "month") {
    const bounds = monthBounds(month);
    period = formatMonth(month);
    from = bounds?.from ?? state.workspace.periodStart;
    to = bounds?.to ?? state.workspace.periodStart;
  } else if (periodMode === "quarter") {
    const bounds = financialQuarterBounds(quarterStart);
    period = bounds?.label ?? "Current quarter";
    from = bounds?.from ?? state.workspace.periodStart;
    to = bounds?.to ?? state.workspace.periodStart;
  } else if (periodMode === "year") {
    const year = Number(yearStart);
    period = `FY${year}-${String(year + 1).slice(-2)}`;
    from = `${year}-04-01`;
    to = `${year + 1}-03-31`;
  } else {
    const fromBounds = monthBounds(fromMonth);
    const toBounds = monthBounds(toMonth);
    period = fromMonth === toMonth ? formatMonth(fromMonth) : `${formatMonth(fromMonth)} – ${formatMonth(toMonth)}`;
    from = fromBounds?.from ?? state.workspace.periodStart;
    to = toBounds?.to ?? state.workspace.periodStart;
  }
  const dashboard = computeDashboard(state, from, to);
  const gst = buildGstSummary(state, from, to);
  const recordedPurchaseGst = round2(state.purchases
    .filter((purchase) => purchase.date >= from && purchase.date <= to)
    .reduce((total, purchase) => total + purchaseGst(purchase), 0));
  const documents = [...dashboard.documents].sort((a, b) =>
    b.documentDate.localeCompare(a.documentDate),
  );
  const documentPageSize = 50;
  const lastDocumentPage = Math.max(0, Math.ceil(documents.length / documentPageSize) - 1);
  const currentDocumentPage = Math.min(documentPage, lastDocumentPage);
  const visibleDocuments = documents.slice(currentDocumentPage * documentPageSize, (currentDocumentPage + 1) * documentPageSize);
  const periodPurchases = state.purchases.filter(p => p.date >= from && p.date <= to);
  const periodExpenses = state.expenses.filter(e => e.date >= from && e.date <= to);
  const rowsNeedingMapping = state.importRows.filter(row => {
    const date = row.documentDate ?? row.orderDate;
    return row.status === "needs_review" && Boolean(date && date >= from && date <= to);
  }).length;
  const purchasesMissingEvidence = periodPurchases.filter((purchase) =>
    !purchase.invoiceNo.trim() || purchase.invoiceNo.trim().toLowerCase() === "nil" ||
    !state.suppliers.some((supplier) => supplier.id === purchase.supplierId && supplier.name.trim()),
  ).length;
  const taxTreatmentMismatchCount = documents.filter((document) =>
    document.status === "issued" && document.taxType !== "exempt" &&
    document.taxType !== (document.placeOfSupplyCode.trim().padStart(2, "0") === state.workspace.stateCode.trim().padStart(2, "0") ? "cgst_sgst" : "igst"),
  ).length;
  const documentsMissingPlaceOfSupply = documents.filter((document) =>
    document.status === "issued" && document.taxType !== "exempt" && !document.placeOfSupplyCode.trim(),
  ).length;
  const lifecycleOrders = state.orders.filter(order => order.orderDate >= from && order.orderDate <= to);
  const returnFeeTotal = lifecycleOrders.reduce((sum, order) => sum + (order.returnFee ?? 0), 0);
  const writtenOffStockTotal = lifecycleOrders.reduce((sum, order) => sum + (order.returnWriteoffCost ?? 0), 0);
  const customerReturnCount = lifecycleOrders.filter(order => order.events.some(event => event.status === "return_customer")).length;
  const rtoCount = lifecycleOrders.filter(order => order.events.some(event => event.status === "return_rto")).length;

  const periodKey = `${from}__${to}`;
  const workingPaper = buildCaWorkingPaper(state, from, to);
  const exceptions = businessReadiness(state, from, to);
  const reviewCount = workingPaper.issues.length + exceptions.length;
  const outputGst = round2(dashboard.netTax);
  const inputGstMismatch = recordedPurchaseGst > 0;
  const exportWorkingPaper = () => {
    const manifest: Array<Array<string | number | null | undefined>> = [
      ["Cresco CA review pack — working paper, not a GST portal upload"],
      ["Legal name", state.workspace.legalName],
      ["GSTIN", state.workspace.gstin],
      ["Period", period],
      ["From", from],
      ["To", to],
      ["Scope", "Issued documents and recorded purchases. Purchase GST is not an ITC claim."],
      ["Review required", "Confirm supply classification, GSTR-2B reconciliation and ITC eligibility with your CA."],
      ["Recorded purchase GST", recordedPurchaseGst],
      [],
      ["Review items"],
      ...workingPaper.issues.map(issue => [issue]),
      ...exceptions.map(issue => [issue.title, issue.detail]),
      [],
      ["Monthly output summary"],
      ["Period", "Invoices", "Credit notes", "Taxable", "CGST", "SGST", "IGST", "Total tax", "Net total"],
      ...gst.monthly.map(row => [row.period, row.invoices, row.creditNotes, row.taxable,
        row.cgst, row.sgst, row.igst, round2(row.cgst + row.sgst + row.igst), row.total]),
      [],
      ["Source register"],
      ...workingPaper.rows,
    ];
    downloadCsv(`cresco-ca-review-${sanitizeFilename(period)}.csv`, manifest);
    recordAudit("Working paper exported", `CA review pack for ${period} exported.`);
  };

  const sections: Array<[string, CaPackSection]> = [
    ["Overview", "overview"],
    ["GST Summary", "gst-summary"],
    ["Sales Documents", "sales-documents"],
    ["Purchase GST", "purchase-gst"],
    ["Reconciliation", "reconciliation"],
    ["Filing Review", "filing-review"],
    ["Exports", "exports"],
  ];

  const periodQuery = new URLSearchParams({ mode: periodMode, from, to }).toString();
  const sectionHref = (route: CaPackSection) => `${route === "overview" ? "/ca-pack" : `/ca-pack/${route}`}?${periodQuery}`;

  return (
    <div className="ca-workspace space-y-5">
      <div className="ca-review-banner">
        <div className="ca-banner-icon"><AlertTriangle className="size-5" aria-hidden /></div>
        <div className="min-w-0 flex-1">
          <Badge tone="warning">Draft · CA review required</Badge>
          <p>{reviewCount > 0 ? `${reviewCount} review item(s) need attention before filing. Review the checklist and source records below.` : "Review source records and confirm all figures with your CA before filing."}</p>
        </div>
        <Link href={sectionHref("filing-review")} className={secondaryButtonClass}>Review items <ChevronRight className="size-4" aria-hidden /></Link>
      </div>

      <PageHeader
        title="GST & accounting pack"
        description={`Prepare monthly, quarterly or annual GST summaries and working papers for ${state.workspace.legalName || state.workspace.tradeName}.`}
        actions={<button type="button" className={primaryButtonClass} onClick={exportWorkingPaper}><FolderOpen className="size-4" aria-hidden /> Prepare working papers</button>}
      />
      <div className="ca-period-row">
        <Badge tone="primary">{period} · GSTIN {state.workspace.gstin || "Not provided"}</Badge>
        <div className="ca-period-controls">
          {([["month", "Month"], ["quarter", "Quarter"], ["year", "Financial Year"], ["custom", "Custom"]] as const).map(([mode, label]) =>
            <button type="button" key={mode} aria-pressed={periodMode === mode} onClick={() => setPeriodMode(mode)}>{label}</button>)}
        </div>
        <div className="ca-period-selects">
          {periodMode === "month" ? <label>Month<input type="month" value={month} onChange={(event) => { if (monthBounds(event.target.value)) setSelectedMonth(event.target.value); }} /></label> : null}
          {periodMode === "quarter" ? <label>Quarter<select value={quarterStart} onChange={(event) => setSelectedQuarter(event.target.value)}>{quarterOptions.map((option) => <option key={option} value={option}>{financialQuarterBounds(option)?.label ?? option}</option>)}</select></label> : null}
          {periodMode === "year" ? <label>Financial year<select value={yearStart} onChange={(event) => setSelectedYear(event.target.value)}>{yearOptions.map((option) => <option key={option} value={option}>FY{option}-{String(Number(option) + 1).slice(-2)}</option>)}</select></label> : null}
          {periodMode === "custom" ? <>
            <label>From month<input type="month" value={fromMonth} onChange={(event) => { const next = event.target.value; if (!monthBounds(next)) return; setCustomFromMonth(next); if (next > toMonth) setCustomToMonth(next); }} /></label>
            <label>To month<input type="month" value={toMonth} onChange={(event) => { const next = event.target.value; if (!monthBounds(next)) return; setCustomToMonth(next); if (next < fromMonth) setCustomFromMonth(next); }} /></label>
          </> : null}
          <span>{formatDate(from)} – {formatDate(to)}</span>
        </div>
      </div>

      <nav className="ca-section-nav" aria-label="CA Pack sections">
        {sections.map(([label, route]) => <Link key={route} href={sectionHref(route)} aria-current={section === route ? "page" : undefined}>{label}</Link>)}
      </nav>

      {section === "overview" ? <>
      <section id="ca-overview" className="scroll-mt-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Net sales incl. GST" value={formatINR(dashboard.netSales)} detail={`${dashboard.invoiceCount} invoices · ${dashboard.creditNoteCount} credit notes`} icon={FileText} tone="primary" />
          <StatCard label="Output GST · working paper" value={formatINR(outputGst)} detail={`Taxable value ${formatINR(dashboard.netTaxable)} · CA review`} icon={ShieldCheck} tone="neutral" />
          <StatCard label="Purchase GST recorded" value={formatINR(recordedPurchaseGst)} detail={inputGstMismatch ? "Recorded amount only · ITC eligibility unverified" : "No purchase input GST recorded for this period"} icon={ShieldCheck} tone={inputGstMismatch ? "warning" : "neutral"} />
          <StatCard label="Estimated profit" value={formatINR(dashboard.estimatedProfit)} detail="Document based estimate · not certified" icon={CheckCircle2} tone={dashboard.estimatedProfit >= 0 ? "success" : "error"} />
        </div>
        <Card className="mt-4">
          <div className="ca-workspace-summary">
            <div><p className="ca-eyebrow">{state.workspace.tradeName} · GSTIN</p><h2>Period {formatDate(from)} to {formatDate(to)}</h2><p>Legal name {state.workspace.legalName} · {state.workspace.state} · state code {state.workspace.stateCode}. {state.workspace.isDemo ? "Demo workspace figures." : "Working paper requires CA review before filing."}</p></div>
            <div className="ca-gst-total"><span>Output GST · working paper</span><strong>{formatINR(dashboard.netTax)}</strong><small>B2C output only · before CA review</small></div>
          </div>
        </Card>
      </section>
      <CaCloseWorkflow key={`overview-${periodKey}`} periodKey={periodKey} compact workflowHref={sectionHref("filing-review")} />
      </> : null}

      {section === "reconciliation" ? <section id="ca-reconciliation" className="scroll-mt-6">
      {!state.workspace.isDemo && state.role === "owner" ? <CaMonthPack /> : null}
      <Gstr1DocumentSeries state={state} />
      <Gstr1B2csDraft state={state} />
      <Gstr1MarketplaceReview state={state} />
      <Gstr2bReconciliation state={state} />
      </section> : null}

      {section === "filing-review" ? <>
      <CaCloseWorkflow key={`workflow-${periodKey}`} periodKey={periodKey} />
      <div id="ca-filing" className="scroll-mt-6"><Card>
        <CardHeader title="Filing review items" description="Resolve these items with your CA before preparing a statutory return." />
        <div className="space-y-2 p-5 text-sm">
          <p>Confirm supply classification and reconcile purchase GST with GSTR-2B. Recorded GST alone does not establish eligible input credit.</p>
          {workingPaper.issues.length ? <ul className="list-disc space-y-1 pl-5">
            {workingPaper.issues.map(issue => <li key={issue}>{issue}</li>)}
          </ul> : <p>No additional record gaps found in this period.</p>}
          <p className="text-xs text-on-surface-variant">{workingPaper.documentCount} issued documents · {workingPaper.purchaseCount} purchase bills</p>
        </div>
      </Card></div>
      </> : null}

      {section === "overview" ? <Card className="border-[#cfe3ff] bg-[#f5faff]">
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#24526f]">
              {state.workspace.tradeName} · GSTIN {state.workspace.gstin}
            </p>
            <h2 className="mt-1 font-display text-[20px] font-bold text-[#003352]">
              Period {formatDate(from)} to {formatDate(to)}
            </h2>
            <p className="mt-1 max-w-2xl text-[12px] leading-5 text-[#24526f]">
              Legal name {state.workspace.legalName} · {state.workspace.state} · state
              code {state.workspace.stateCode}. {state.workspace.isDemo
                ? "This is a demo workspace, not the statutory books."
                : "This working paper still needs your CA's review before filing."}
            </p>
          </div>
          <div className="ca-gst-total-compact shrink-0 rounded-lg border border-[#cfe3ff] bg-white/70 px-4 py-3 text-right">
            <p className="text-[10px] font-bold uppercase tracking-[0.3px] text-[#24526f]">
              Output GST (working paper)
            </p>
            <p className="font-display text-[22px] font-bold tabular-nums text-[#003352]">
              {formatINR(dashboard.netTax)}
            </p>
            <p className="text-[10px] text-[#24526f]">B2C output only · before CA review</p>
          </div>
        </div>
      </Card> : null}

      {section === "purchase-gst" ? <section id="ca-purchases" className="scroll-mt-6 space-y-3" aria-labelledby="ca-financial-summary">
        <h2 id="ca-financial-summary" className="text-sm font-semibold text-on-surface">Financial summary</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          label="Issued-document net sales"
          value={formatINR(dashboard.netSales)}
          detail={`${dashboard.invoiceCount} invoices · ${dashboard.creditNoteCount} credit notes`}
          icon={FileText}
          tone="primary"
        />
        <StatCard
          label="Net taxable value"
          value={formatINR(dashboard.netTaxable)}
          detail="Invoice lines plus charges less credit notes"
          icon={ShieldCheck}
          tone="neutral"
        />
        <StatCard
          label="Document-based estimate"
          value={formatINR(dashboard.estimatedProfit)}
          detail="Issued-document taxable sales less estimated COGS and expenses"
          icon={CheckCircle2}
          tone={dashboard.estimatedProfit >= 0 ? "success" : "error"}
        />
        <StatCard
          label="Input GST recorded"
          value={formatINR(recordedPurchaseGst)}
          detail="Purchase bills · recorded amount only, not an ITC determination"
          icon={ShieldCheck}
          tone="warning"
        />
        <StatCard
          label="Rows needing mapping"
          value={String(rowsNeedingMapping)}
          detail="Imported rows that still need review"
          icon={AlertTriangle}
          tone={rowsNeedingMapping > 0 ? "warning" : "success"}
        />
        </div>
      </section> : null}

      {section === "overview" ? <>
      <Card>
        <CardHeader
          title="Dashboard reconciliation"
          description="Management figures for the selected period. The GST working paper uses issued documents only."
        />
        <div className="grid gap-4 p-5 sm:grid-cols-3">
          <StatCard label="Dashboard net sales" value={formatINR(dashboard.dashboardNetSales)} detail="Issued documents plus paid unbilled orders, less uncredited returns" icon={FileText} tone="primary" />
          <StatCard label="Order adjustments" value={formatINR(dashboard.paidOrdersSales - dashboard.paidOrdersReturns)} detail="Unbilled paid sales less uncredited order returns · GST-inclusive" icon={ShieldCheck} tone="neutral" />
          <StatCard label="Management estimate" value={formatINR(dashboard.managementProfit)} detail="Estimated taxable sales less recorded costs and expenses" icon={CheckCircle2} tone={dashboard.managementProfit >= 0 ? "success" : "error"} />
        </div>
      </Card>

      <section aria-labelledby="ca-lifecycle-summary" className="space-y-3">
        <h2 id="ca-lifecycle-summary" className="text-sm font-semibold text-on-surface">Returns &amp; order lifecycle</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard label="Reverse shipping fees" value={formatINR(returnFeeTotal)} detail={`${customerReturnCount} customer returns · CA review`} icon={AlertTriangle} tone="warning" />
          <StatCard label="Written-off stock" value={formatINR(writtenOffStockTotal)} detail="Returned units marked not resellable · CA review" icon={AlertTriangle} tone="warning" />
          <StatCard label="Returns and RTO" value={`${customerReturnCount} / ${rtoCount}`} detail="Order-date cohort, including inspected returns" icon={Clock3} tone="neutral" />
        </div>
      </section></> : null}

      {section === "reconciliation" || section === "filing-review" ? <BuyerReview state={state} from={from} to={to} /> : null}

      {section === "filing-review" ? <Card>
          <CardHeader title="Business exceptions" description="Review these period-specific checks against original records. Cash is cumulative through the period end." />
          {exceptions.length === 0 ? <p className="p-4 text-sm text-on-surface-variant">No exceptions detected by these checks. CA review is still required.</p> :
            <div className="divide-y divide-outline-variant">{exceptions.map(issue =>
              <div key={issue.key} className="flex flex-wrap items-start gap-3 p-4">
                <Badge tone="warning">{issue.priority === "high" ? "High priority" : "Review"}</Badge>
                <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-on-surface">{issue.title}</p>
                  <p className="mt-1 text-xs text-on-surface-variant">{issue.detail}</p></div>
                <Link href={issue.href} className="text-xs font-semibold text-primary-container underline">Open records</Link>
              </div>)}</div>}
        </Card> : null}

      {section === "filing-review" ? <Card>
          <CardHeader
            title="Readiness checklist"
            description="A draft pack is not a filing. Each item is either provided or explicitly marked open."
          />
          <div className="divide-y divide-outline-variant">
              <ChecklistItem
                status={documents.length > 0 ? "done" : "open"}
                title="Sales documents recorded"
                detail={`${documents.length} issued invoices and credit notes are available for this period. Reconcile them with platform statements.`}
              />
              <ChecklistItem
                status={periodPurchases.length > 0 && purchasesMissingEvidence === 0 ? "done" : "open"}
                title="Purchase bills recorded"
                detail={periodPurchases.length === 0
                  ? "No purchase bills are recorded for this period. Add each bill with supplier and invoice number, then retain the original document."
                  : purchasesMissingEvidence > 0
                    ? `${purchasesMissingEvidence} of ${periodPurchases.length} purchase bills lack a valid supplier or invoice number. They need supporting documents and CA review.`
                    : `${periodPurchases.length} purchase bills have supplier and invoice references. Confirm original documents and eligible input tax credit with your CA.`}
              />
              <ChecklistItem
                status={periodExpenses.length > 0 ? "done" : "open"}
                title="Business expenses recorded"
                detail={`${periodExpenses.length} expenses are recorded for this period. Check supporting receipts and payment records.`}
              />
              <ChecklistItem
                status={rowsNeedingMapping === 0 ? "done" : "open"}
                title="Imported rows mapped"
                detail={rowsNeedingMapping === 0 ? "No dated import rows in this period are awaiting product mapping." : `${rowsNeedingMapping} imported rows need product mapping.`}
              />
              <ChecklistItem
                status="open"
                title="GST and HSN review"
                detail="Have your CA verify tax rates, HSN classifications, place of supply and credit notes before filing."
              />
              <ChecklistItem
                status={taxTreatmentMismatchCount === 0 && documentsMissingPlaceOfSupply === 0 ? "done" : "open"}
                title="Place of supply and tax split"
                detail={taxTreatmentMismatchCount === 0 && documentsMissingPlaceOfSupply === 0
                  ? "Recorded tax splits agree with the workspace state code and place of supply code."
                  : `${taxTreatmentMismatchCount} issued document(s) have a conflicting tax split and ${documentsMissingPlaceOfSupply} lack a place of supply code. Preserve issued records and reconcile with your CA before filing.`}
              />
              <ChecklistItem
                status="open"
                title="Marketplace settlement reconciliation"
                detail="Reconcile Meesho settlement statements and bank remittances with the recorded sales."
              />
          </div>
        </Card> : null}

      {section === "gst-summary" ? <Card>
          <CardHeader title="Output GST for selected period" description="Issued invoices less credit notes, grouped by document date. Amounts are for CA review." />
          <div className="grid gap-4 p-5 sm:grid-cols-3">
            <StatCard label="Invoices incl. GST" value={formatINR(dashboard.invoicesTotal)} detail={`${dashboard.invoiceCount} issued invoices`} icon={FileText} tone="primary" />
            <StatCard label="Credit notes incl. GST" value={formatINR(dashboard.creditNotesTotal)} detail={`${dashboard.creditNoteCount} issued credit notes`} icon={FileText} tone="warning" />
            <StatCard label="Net output GST" value={formatINR(dashboard.netTax)} detail={`Net taxable value ${formatINR(dashboard.netTaxable)}`} icon={ShieldCheck} tone="neutral" />
          </div>
          <CardHeader
            title="GST summary by month"
            description="Net of credit notes. Periods follow document dates."
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[580px] text-left text-[12px]">
              <thead className="bg-surface-container-low text-[10px] uppercase tracking-[0.3px] text-on-surface-variant">
                <tr>
                  <th className="px-4 py-2.5 font-bold">Period</th>
                  <th className="px-3 py-2.5 text-right font-bold">Taxable</th>
                  <th className="px-3 py-2.5 text-right font-bold">CGST</th>
                  <th className="px-3 py-2.5 text-right font-bold">SGST</th>
                  <th className="px-3 py-2.5 text-right font-bold">IGST</th>
                  <th className="px-4 py-2.5 text-right font-bold">Total tax</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {gst.monthly.map((row) => (
                  <tr key={row.period}>
                    <td className="px-4 py-2.5 font-bold text-on-surface">
                      {formatMonth(row.period)}
                      <span className="ml-1 font-normal text-on-surface-variant">
                        ({row.invoices} inv / {row.creditNotes} CN)
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {formatINR(row.taxable)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {formatINR(row.cgst)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {formatINR(row.sgst)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {formatINR(row.igst)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold tabular-nums">
                      {formatINR(row.cgst + row.sgst + row.igst)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-outline-variant px-4 py-3 text-[11px] leading-4 text-on-surface-variant">
            Figures are computed from the documents loaded in this workspace for the
            selected period. They are not an independent reconciliation of the source
            workbook.
          </div>
        </Card> : null}

      {section === "gst-summary" ? <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader
            title="HSN summary"
            description="Issued HSNs are preserved. Aliases are normalised only in the reporting view."
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-[12px]">
              <thead className="bg-surface-container-low text-[10px] uppercase tracking-[0.3px] text-on-surface-variant">
                <tr>
                  <th className="px-4 py-2.5 font-bold">HSN</th>
                  <th className="px-3 py-2.5 text-right font-bold">Taxable</th>
                  <th className="px-3 py-2.5 text-right font-bold">Tax</th>
                  <th className="px-3 py-2.5 text-right font-bold">Docs</th>
                  <th className="px-4 py-2.5 font-bold">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {gst.hsn.map((row) => (
                  <tr key={row.hsn}>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-on-surface">
                      {row.hsn}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {formatINR(row.taxable)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {formatINR(row.cgst + row.sgst + row.igst)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{row.docs}</td>
                    <td className="px-4 py-2.5 text-[11px] text-on-surface-variant">
                      {state.workspace.isDemo
                        ? row.hsn === "761510"
                          ? "Legacy grinder HSN · flag"
                          : row.hsn === "7117"
                            ? "Alias of 711719"
                            : "Current"
                        : "As recorded · confirm with CA"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Place of supply"
            description={state.workspace.isDemo ? "Inter-state and intra-state split from the demo ledger." : "Inter-state and intra-state split from your Supabase ledger."}
          />
          <div className="divide-y divide-outline-variant">
            {gst.states.map((row) => (
              <div key={row.state} className="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="text-[12px] font-bold text-on-surface">{row.state}</p>
                  <p className="text-[10px] text-on-surface-variant">{row.docs} documents</p>
                </div>
                <div className="text-right">
                  <p className="text-[12px] font-bold tabular-nums text-on-surface">
                    {formatINR(row.total)}
                  </p>
                  <p className="text-[10px] text-on-surface-variant">
                    Tax {formatINR(row.tax)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </section> : null}

      {section === "sales-documents" ? <div id="ca-documents" className="scroll-mt-6"><Card>
        <CardHeader
          title="Document register"
          description="Invoices and credit notes included in this draft period. Open a document in Sales for line-level detail."
          action={<Badge tone="neutral">{documents.length} documents</Badge>}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-[12px]">
            <thead className="bg-surface-container-low text-[10px] uppercase tracking-[0.3px] text-on-surface-variant">
              <tr>
                <th className="px-4 py-2.5 font-bold">Date</th>
                <th className="px-3 py-2.5 font-bold">Type</th>
                <th className="px-3 py-2.5 font-bold">Document</th>
                <th className="px-3 py-2.5 font-bold">Order</th>
                <th className="px-3 py-2.5 text-right font-bold">Taxable</th>
                <th className="px-3 py-2.5 text-right font-bold">Tax</th>
                <th className="px-4 py-2.5 text-right font-bold">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {visibleDocuments.map((document) => {
                const totals = documentTotals(document);
                return (
                  <tr key={document.id} className="hover:bg-surface-container-low/60">
                    <td className="px-4 py-2.5 text-on-surface-variant">
                      {formatDate(document.documentDate)}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tone={document.type === "invoice" ? "primary" : "warning"}>
                        {document.type === "invoice" ? "Invoice" : "Credit note"}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-on-surface">
                      {document.documentNumber}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[10px] text-on-surface-variant">
                      {document.orderId}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {formatINR(totals.taxable)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {formatINR(totals.tax)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold tabular-nums">
                      {formatINR(totals.total)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {lastDocumentPage > 0 ? <div className="flex items-center justify-end gap-3 p-3">
          <button type="button" className={secondaryButtonClass} disabled={currentDocumentPage === 0} onClick={() => setDocumentPage(currentDocumentPage - 1)}>Previous</button>
          <span className="text-xs">Page {currentDocumentPage + 1} of {lastDocumentPage + 1}</span>
          <button type="button" className={secondaryButtonClass} disabled={currentDocumentPage === lastDocumentPage} onClick={() => setDocumentPage(currentDocumentPage + 1)}>Next</button>
        </div> : null}
      </Card></div> : null}

      {section === "exports" ? <div id="ca-exports" className="scroll-mt-6"><Card className="border-warning-container bg-warning-container/40">
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start">
          <LockKeyhole className="mt-0.5 size-4 shrink-0 text-on-warning-container" aria-hidden />
          <div>
            <button type="button" className={primaryButtonClass} onClick={exportWorkingPaper}>
              Download working paper CSV
            </button>
            <h2 className="mt-4 font-display text-[16px] font-semibold text-on-warning-container">
              Review notes for the CA
            </h2>
            <ul className="mt-2 space-y-1 text-[12px] leading-5 text-on-warning-container">
              <li>
                Scope: output GST only, computed by extracting tax from inclusive
                document totals. Purchase input tax credit is not modeled here.
              </li>
              <li>
                Buyer classification may be missing on legacy documents. Review the buyer register and line HSN rates with your CA.
              </li>
              <li>
                Credit notes follow their own document date and stay in their own period.
              </li>
              <li>
                Preserve issued HSN values; normalise aliases only for matching, never in
                the source document.
              </li>
              <li>
                Confirm with the CA before treating any figure here as filing-ready.
              </li>
            </ul>
          </div>
        </div>
      </Card></div> : null}
    </div>
  );
}

function ChecklistItem({
  status,
  title,
  detail,
}: {
  status: "open" | "done";
  title: string;
  detail: string;
}) {
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <span
        className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ${
          status === "done"
            ? "bg-success-container text-on-success-container"
            : "bg-warning-container text-on-warning-container"
        }`}
      >
        {status === "done" ? (
          <CheckCircle2 className="size-3.5" aria-hidden />
        ) : (
          <AlertTriangle className="size-3.5" aria-hidden />
        )}
      </span>
      <div className="min-w-0">
        <p className="text-[12px] font-bold text-on-surface">{title}</p>
        <p className="mt-0.5 text-[11px] leading-4 text-on-surface-variant">{detail}</p>
      </div>
      <Badge tone={status === "done" ? "success" : "warning"} className="ml-auto shrink-0">
        {status === "done" ? "Ready" : "Open"}
      </Badge>
    </div>
  );
}
