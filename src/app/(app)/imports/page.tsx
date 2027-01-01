"use client";

import { useRef, useState, useCallback } from "react";
import { History } from "lucide-react";
import type { ChangeEvent, MouseEvent } from "react";
import * as XLSX from "xlsx";
import { useDemo } from "@/components/demo-provider";
import {
  AccessDenied,
  Badge,
  Card,
  CardHeader,
  PageHeader,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/ui";
import { formatINR, round2 } from "@/lib/accounting";
import { can, ROLE_LABELS } from "@/lib/permissions";
import type { ImportRow, ImportStatus, Platform, Product } from "@/lib/types";
import { MeeshoImportPanel } from "@/components/meesho-import-panel";
import { MeeshoSalesSummary } from "@/components/meesho-sales-summary";

type ImportFileResult = {
  rows: ImportRow[];
  errors: string[];
};

const PLATFORMS: Platform[] = ["Meesho", "Amazon", "Flipkart", "Website", "Offline"];

function normalizeHeader(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function getField(row: Record<string, unknown>, aliases: string[]) {
  const keys = new Set(aliases.map(normalizeHeader));
  const entry = Object.entries(row).find(([header]) => keys.has(normalizeHeader(header)));
  return entry?.[1];
}

function toText(value: unknown) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function toNumber(value: unknown) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const parsed = Number(toText(value).replace(/[₹,\s]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function toDate(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }

  if (typeof value === "number") {
    const serial = XLSX.SSF.parse_date_code(value);
    if (!serial) return null;
    return `${serial.y}-${String(serial.m).padStart(2, "0")}-${String(serial.d).padStart(2, "0")}`;
  }

  const text = toText(value);
  if (!text) return null;
  const dmy = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const [, day, month, year] = dmy;
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (
      date.getUTCFullYear() !== Number(year) ||
      date.getUTCMonth() !== Number(month) - 1 ||
      date.getUTCDate() !== Number(day)
    ) {
      return null;
    }
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

function parsePlatform(value: unknown): Platform | null {
  const normalized = normalizeHeader(toText(value));
  return PLATFORMS.find((platform) => normalizeHeader(platform) === normalized) ?? null;
}

async function parseImportFile(file: File, products: Product[]): Promise<ImportFileResult> {
  const workbook = XLSX.read(await file.arrayBuffer(), {
    type: "array",
    cellDates: true,
  });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!firstSheet) return { rows: [], errors: ["The file does not contain a worksheet."] };

  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
    defval: "",
  });
  if (rawRows.length === 0) {
    return { rows: [], errors: ["The first worksheet does not contain any data rows."] };
  }

  const batchId = `batch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const rows: ImportRow[] = [];
  const errors: string[] = [];

  rawRows.forEach((rawRow, index) => {
    const rowNumber = index + 2;
    const platformValue = getField(rawRow, ["platform", "marketplace"]);
    const platform = platformValue ? parsePlatform(platformValue) : "Meesho";
    const orderId = toText(
      getField(rawRow, ["order_id", "order id", "platform_order_id", "order number", "invoice no"]),
    );
    const platformSku = toText(
      getField(rawRow, ["sku", "product_sku", "seller sku", "supplier sku"]),
    );
    const quantity = toNumber(getField(rawRow, ["qty", "quantity", "units"]));
    const gross = toNumber(
      getField(rawRow, ["gross", "gross amount", "total", "amount", "order amount"]),
    );
    const documentDate = toDate(
      getField(rawRow, ["document date", "invoice date", "date", "order date", "created date"]),
    );
    const rowErrors: string[] = [];

    if (!platform) rowErrors.push("Unknown marketplace.");
    if (!orderId) rowErrors.push("Missing order ID.");
    if (!platformSku) rowErrors.push("Missing product SKU.");
    if (quantity <= 0) rowErrors.push("Quantity must be greater than zero.");
    if (gross <= 0) rowErrors.push("Gross amount must be greater than zero.");
    if (!documentDate) rowErrors.push("Missing or invalid document date.");

    if (rowErrors.length > 0 || !platform || !documentDate) {
      errors.push(`Row ${rowNumber}: ${rowErrors.join(" ")}`);
      return;
    }

    const matchingProduct = products.find(
      (product) =>
        normalizeHeader(product.sku) === normalizeHeader(platformSku) ||
        product.listings.some(
          (listing) =>
            listing.platform === platform &&
            normalizeHeader(listing.platformSku) === normalizeHeader(platformSku),
        ),
    );
    const discount = toNumber(getField(rawRow, ["discount", "discount amount"]));
    const taxable = toNumber(getField(rawRow, ["taxable", "taxable amount"]));
    const tax = toNumber(getField(rawRow, ["tax", "gst", "tax amount"]));
    const total = toNumber(getField(rawRow, ["total", "total amount"])) || gross;
    const orderDate = toDate(getField(rawRow, ["order date", "order_date"])) ?? documentDate;

    rows.push({
      id: `${batchId}_${index + 1}`,
      batchId,
      sourceLineNo: rowNumber,
      platform,
      platformOrderId: orderId,
      platformSku,
      description: toText(getField(rawRow, ["description", "product description", "item name"])),
      hsn: toText(getField(rawRow, ["hsn", "hsn code", "hsn_code"])),
      qty: quantity,
      gross,
      discount,
      taxable,
      tax,
      total,
      suggestedProductId: matchingProduct?.id ?? "",
      mappedProductId: undefined,
      confidence: matchingProduct ? 0.95 : 0,
      status: "needs_review",
      issues: matchingProduct ? [] : ["Choose the matching product."],
      documentDate,
      orderDate,
    });
  });

  if (rows.length === 0 && errors.length === 0) {
    errors.push("The worksheet does not contain importable rows.");
  }
  return { rows, errors };
}

function scrollToImportSection(event: MouseEvent<HTMLButtonElement>, id: string) {
  const main = event.currentTarget.closest("main");
  const target = main?.querySelector<HTMLElement>(`#${id}`);
  if (!main || !target) return;
  const top = target.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop - 16;
  if (getComputedStyle(main).overflowY === "auto" && main.scrollHeight > main.clientHeight) {
    main.scrollTo({ top, behavior: "instant" });
  } else {
    window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 80, behavior: "instant" });
  }
}

export default function ImportsPage() {
  const { state, ignoreImportRow, postReadyImports, stageImportRows, updateMapping } = useDemo();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [uploadMessage, setUploadMessage] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [rowFilter, setRowFilter] = useState<"all" | ImportStatus>("all");
  const [registerPage, setRegisterPage] = useState(0);
  const canManageImports = can(state.role, "manage:imports");

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || !canManageImports) return;

    setUploadErrors([]);
    setUploadMessage("");
    if (file.size > 15 * 1024 * 1024) {
      setUploadErrors(["Choose a file smaller than 15 MB."]);
      return;
    }

    setIsUploading(true);
    try {
      const result = await parseImportFile(file, state.products);
      if (result.rows.length > 0) {
        const added = stageImportRows(result.rows);
        setUploadMessage(added > 0
          ? `${added} valid row(s) added to the review queue.${added < result.rows.length ? ` ${result.rows.length - added} duplicate row(s) skipped.` : ""}`
          : "No new rows added; all valid rows are already in the import register.");
      }
      setUploadErrors(result.errors);
      if (result.rows.length === 0 && result.errors.length === 0) {
        setUploadErrors(["No valid rows were found in the file."]);
      }
    } catch (error) {
      setUploadErrors([
        `Could not read this file: ${error instanceof Error ? error.message : "unknown error"}`,
      ]);
    } finally {
      setIsUploading(false);
    }
  };

  const reviewRows = state.importRows.filter((row) => row.status === "needs_review");
  const readyCount = state.importRows.filter((row) => row.status === "ready").length;
  const importedCount = state.importRows.filter((row) => row.status === "imported").length;
  const ignoredCount = state.importRows.filter((row) => row.status === "ignored").length;
  const visibleRows = state.importRows.filter((row) => rowFilter === "all" || row.status === rowFilter);
  const registerPageSize = 50;
  const lastRegisterPage = Math.max(0, Math.ceil(visibleRows.length / registerPageSize) - 1);
  const currentRegisterPage = Math.min(registerPage, lastRegisterPage);
  const registerRows = visibleRows.slice(currentRegisterPage * registerPageSize, (currentRegisterPage + 1) * registerPageSize);

  const importSampleRows = useCallback(() => {
    const sampleRows: ImportRow[] = [
      {
        id: "sample_1",
        batchId: "sample_batch",
        platform: "Offline" as Platform,
        platformOrderId: "DEMO001",
        platformSku: "P01",
        description: "Electric Grinder",
        hsn: "850940",
        qty: 4,
        gross: 1720,
        discount: 0,
        taxable: round2(1720 / 1.18),
        tax: round2(1720 - (1720 / 1.18)),
        total: 1720,
        suggestedProductId: "prod_p01",
        mappedProductId: "prod_p01",
        confidence: 0.95,
        status: "ready" as ImportStatus,
        issues: [],
        documentDate: "2026-11-15",
        orderDate: "2026-11-15",
      },
      {
        id: "sample_2",
        batchId: "sample_batch",
        platform: "Offline" as Platform,
        platformOrderId: "DEMO002",
        platformSku: "P14",
        description: "Gold-Plated Geometric Enamel & Rhinestone Floral Adjustable Finger Rings",
        hsn: "711719",
        qty: 2,
        gross: 140,
        discount: 0,
        taxable: round2(140 / 1.03),
        tax: round2(140 - (140 / 1.03)),
        total: 140,
        suggestedProductId: "prod_p04",
        mappedProductId: "prod_p04",
        confidence: 0.95,
        status: "ready" as ImportStatus,
        issues: [],
        documentDate: "2026-11-15",
        orderDate: "2026-11-15",
      },
    ];

    const added = stageImportRows(sampleRows);
    setUploadMessage(added > 0
      ? `${added} sample row(s) staged for review. Review and post them in a separate step.`
      : "Sample rows are already in the import register; no duplicates were added.");
  }, [stageImportRows]);

  if (!can(state.role, "view:imports")) {
    return <AccessDenied role={ROLE_LABELS[state.role]} />;
  }

  return (
    <div className="imports-workspace space-y-5">
      <PageHeader
        title="Import marketplace reports"
        actions={(state.workspace.isDemo || canManageImports) ? <button type="button" className={secondaryButtonClass} onClick={(event) => scrollToImportSection(event, "import-history")}><History className="size-4" aria-hidden /> Previous imports</button> : null}
        description={state.workspace.isDemo
          ? "Raw platform values are preserved. Review and map rows before posting them to the demo ledger."
          : "Download your Meesho order or payment report from the Supplier Panel, then upload it here. Review and map rows before Cresco updates your workspace."}
      />

      {!canManageImports ? (
        <div className="rounded-xl border border-warning-container bg-warning-container px-4 py-3 text-[12px] leading-5 text-on-warning-container">
          Read-only view. Import actions are disabled for {ROLE_LABELS[state.role]}.
        </div>
      ) : null}

      {!state.workspace.isDemo ? (
        <Card className="border-[#cfe3ff] bg-[#edf6ff]">
          <div className="space-y-1 px-5 py-4 text-[13px] leading-5 text-[#003352]">
            <h2 className="font-bold">How to bring in Meesho data</h2>
            <p>Download the orders or payments file from your Meesho Supplier Panel. Choose the matching report below, preview the rows, fix any product matches, and then post them. Uploading the same report twice will not add it twice.</p>
            <p className="text-xs">Cresco does not sign in to your Meesho account. Import a fresh report when you want to update order or payout information.</p>
          </div>
        </Card>
      ) : null}

      {canManageImports && !state.workspace.isDemo ? <MeeshoImportPanel /> : null}
      {state.role === "owner" && !state.workspace.isDemo ? <MeeshoSalesSummary /> : null}

      <section className="grid grid-cols-2 gap-4 xl:grid-cols-4" aria-label="Import queue summary">
        {[["Staged rows", state.importRows.length], ["Needs review", reviewRows.length], ["Ready to post", readyCount], ["Posted / ignored", `${importedCount} / ${ignoredCount}`]].map(([label, value]) =>
          <Card key={label} className="imports-metric"><p>{label}</p><strong>{value}</strong></Card>)}
      </section>

      {state.workspace.isDemo ? <Card>
        <CardHeader
          title="Import sample data"
          description="Stages sample rows with product mapping for review. Posting is a separate, explicit action."
        />
        <div className="p-3">
          <button
            type="button"
            onClick={() => importSampleRows()}
            disabled={isUploading}
            className={primaryButtonClass}
          >
            {isUploading ? "Processing…" : "Import sample rows"}
          </button>
        </div>
      </Card> : null}

      <Card>
        <CardHeader
          title="Import Excel or CSV"
          description="Choose a file with order ID, date, SKU, quantity, and gross amount columns."
          action={
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading || !canManageImports}
              className={`${primaryButtonClass} cursor-pointer`}
              style={{ cursor: isUploading || !canManageImports ? "not-allowed" : "pointer" }}
            >
              {isUploading ? "Reading file…" : "Choose file"}
            </button>
          }
        />
        <div className="space-y-3 p-5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(event) => void handleFileChange(event)}
            className="sr-only"
            aria-label="Select an Excel or CSV import file"
          />
          {uploadMessage ? <p role="status" className="text-[13px] text-success">{uploadMessage}</p> : null}
          {uploadErrors.length > 0 ? (
            <ul role="alert" className="list-disc space-y-1 pl-5 text-[13px] text-error">
              {uploadErrors.map((error, index) => <li key={`${index}-${error}`}>{error}</li>)}
            </ul>
          ) : null}
        </div>
      </Card>

      {state.importRows.length > 0 ? (
        <Card><div id="import-register" className="scroll-mt-20" />
          <CardHeader
            title="Review and map rows"
            description={`${reviewRows.length} row(s) need product mapping before they can be posted.`}
            action={
              <button
                type="button"
                onClick={() => reviewRows.forEach((row) => ignoreImportRow(row.id))}
                disabled={!canManageImports || reviewRows.length === 0}
                className={secondaryButtonClass}
              >
                Ignore all
              </button>
            }
          />
          <div className="imports-toolbar"><label>Show rows <select value={rowFilter} onChange={(event) => { setRowFilter(event.target.value as "all" | ImportStatus); setRegisterPage(0); }}><option value="all">All statuses</option><option value="needs_review">Needs review</option><option value="ready">Ready</option><option value="imported">Posted</option><option value="ignored">Ignored</option></select></label><span>{visibleRows.length ? currentRegisterPage * registerPageSize + 1 : 0}–{Math.min((currentRegisterPage + 1) * registerPageSize, visibleRows.length)} of {visibleRows.length} matching rows</span></div>
          <div className="overflow-x-auto">
            <table className="imports-table">
              <thead>
                <tr>
                  <th className="border-b border-outline-variant p-2">Order</th>
                  <th className="border-b border-outline-variant p-2">SKU / description</th>
                  <th className="border-b border-outline-variant p-2">Date</th>
                  <th className="border-b border-outline-variant p-2">Qty</th>
                  <th className="border-b border-outline-variant p-2">Gross</th>
                  <th className="border-b border-outline-variant p-2">Status</th>
                  <th className="border-b border-outline-variant p-2">Product</th>
                  <th className="border-b border-outline-variant p-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {registerRows.map((row) => (
                  <tr key={row.id} className="border-b border-outline-variant align-top">
                    <td className="p-2">{row.platformOrderId}<br /><Badge>{row.platform}</Badge></td>
                    <td className="p-2">{row.platformSku}<br />{row.description}<br />HSN {row.hsn || "—"}</td>
                    <td className="p-2">{row.documentDate ?? "—"}</td>
                    <td className="p-2">{row.qty}</td>
                    <td className="p-2">{formatINR(row.gross)}</td>
                    <td className="p-2"><Badge tone={row.status === "needs_review" ? "warning" : row.status === "ready" || row.status === "imported" ? "success" : "neutral"}>{row.status.replace("_", " ")}</Badge>{row.issues.length ? <p className="mt-1 text-xs">{row.issues.join(" ")}</p> : null}</td>
                    <td className="p-2">
                      {row.status === "imported" || row.status === "ignored" ? <span>{state.products.find((product) => product.id === row.mappedProductId)?.name ?? "—"}</span> : <select
                        aria-label={`Map ${row.platformSku} to a product`}
                        value={row.mappedProductId ?? ""}
                        disabled={!canManageImports}
                        onChange={(event) => {
                          if (event.currentTarget.value) updateMapping(row.id, event.currentTarget.value);
                        }}
                        className="min-w-44 rounded-lg border border-outline-variant bg-surface-container-lowest p-2"
                      >
                        <option value="">Choose product</option>
                        {state.products.map((product) => (
                          <option key={product.id} value={product.id}>{product.name} ({product.sku})</option>
                        ))}
                      </select>}
                    </td>
                    <td className="whitespace-nowrap p-2">
                      {row.status === "needs_review" && row.suggestedProductId ? (
                        <button
                          type="button"
                          onClick={() => updateMapping(row.id, row.suggestedProductId)}
                          disabled={!canManageImports}
                          className={`${secondaryButtonClass} mb-2 w-full`}
                        >
                          Use match
                        </button>
                      ) : null}
                      {row.status === "needs_review" ? <button
                        type="button"
                        onClick={() => ignoreImportRow(row.id)}
                        disabled={!canManageImports}
                        className={secondaryButtonClass}
                      >
                        Ignore
                      </button> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {lastRegisterPage > 0 ? <div className="flex items-center justify-end gap-3 p-3">
            <button type="button" className={secondaryButtonClass} disabled={currentRegisterPage === 0} onClick={() => setRegisterPage(currentRegisterPage - 1)}>Previous</button>
            <span className="text-xs">Page {currentRegisterPage + 1} of {lastRegisterPage + 1}</span>
            <button type="button" className={secondaryButtonClass} disabled={currentRegisterPage === lastRegisterPage} onClick={() => setRegisterPage(currentRegisterPage + 1)}>Next</button>
          </div> : null}
        </Card>
      ) : null}

      {state.workspace.isDemo ? <div id="import-history" className="scroll-mt-20"><Card><CardHeader title="Previous import results" description="Posted and ignored rows remain available in the register." /><div className="flex flex-wrap gap-2 p-4">{(["imported", "ignored"] as const).map((status) => <button key={status} type="button" className={secondaryButtonClass} onClick={(event) => { setRowFilter(status); setRegisterPage(0); scrollToImportSection(event, "import-register"); }}>View {status === "imported" ? "posted" : "ignored"} rows</button>)}</div></Card></div> : null}
      <Card>
        <CardHeader
          title="Post reviewed rows"
          description={state.workspace.isDemo
            ? "Rows are added to the demo ledger once. Duplicate platform order/SKU rows are skipped during staging."
            : "Rows are saved to Supabase. Duplicate platform order/SKU rows are skipped during staging."}
          action={
            <button
              type="button"
              onClick={() => postReadyImports()}
              disabled={readyCount === 0 || !canManageImports}
              className={primaryButtonClass}
            >
              Post {readyCount} row(s)
            </button>
          }
        />
        <div className="p-5 text-[13px] text-on-surface-variant">
          {state.workspace.isDemo
            ? "Demo import only. Files and rows stay in this browser."
            : "Reviewed rows and mappings are saved to Supabase. The source spreadsheet itself is not uploaded."}
        </div>
      </Card>
    </div>
  );
}
