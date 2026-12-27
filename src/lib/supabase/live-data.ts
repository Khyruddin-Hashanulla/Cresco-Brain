import type { User } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sortLifecycleEvents } from "@/lib/order-lifecycle";
import type {
  DemoState,
  Expense,
  ImportRow,
  InventoryAdjustment,
  Platform,
  Product,
  Purchase,
  PurchasePayment,
  Role,
  SaleDocument,
  SaleLine,
  SaleCharge,
  LifecycleOrder,
  Supplier,
} from "@/lib/types";

type DbRow = Record<string, unknown>;

function rows<T extends DbRow>(data: unknown): T[] {
  return Array.isArray(data) ? (data as T[]) : [];
}

async function loadWorkspaceRows(client: SupabaseClient, table: string, workspaceId: string, sort = "id", ascending = true) {
  const data: DbRow[] = [];
  const pageSize = 500;
  for (;;) {
    let query = client.from(table).select("*", { count: "exact" }).eq("workspace_id", workspaceId).order(sort, { ascending });
    if (sort !== "id") query = query.order("id");
    const result = await query.range(data.length, data.length + pageSize - 1);
    if (result.error) return { data: null, error: result.error };
    const page = rows<DbRow>(result.data);
    data.push(...page);
    if (page.length === 0 || (result.count != null ? data.length >= result.count : page.length < pageSize)) {
      return { data, error: null };
    }
  }
}

function number(value: unknown, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function platform(value: unknown): Platform {
  const normalized = String(value || "meesho").toLowerCase();
  const platforms: Record<string, Platform> = {
    meesho: "Meesho",
    amazon: "Amazon",
    flipkart: "Flipkart",
    website: "Website",
    offline: "Offline",
  };
  return platforms[normalized] ?? "Meesho";
}

function paymentMode(value: unknown): Purchase["paymentMode"] {
  const normalized = String(value ?? "cash").toLowerCase().replaceAll("_", " ");
  if (normalized === "upi") return "UPI";
  if (normalized === "bank transfer") return "Bank Transfer";
  if (normalized === "neft_rtgs_imps" || normalized === "neft / rtgs / imps") return "NEFT / RTGS / IMPS";
  if (normalized === "cheque") return "Cheque";
  if (normalized === "other") return "Other";
  return "Cash";
}

function jsonObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function jsonArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function metadataFor(user: User) {
  const metadata = user.user_metadata ?? {};
  const businessName = String(metadata.business_name ?? "").trim();
  const tradeName = String(metadata.trade_name ?? "").trim();
  const gstin = String(metadata.gstin ?? "").trim().toUpperCase();
  const state = String(metadata.state ?? "").trim();
  const stateCode = String(metadata.state_code ?? "").trim().padStart(2, "0");
  const periodStart = String(metadata.period_start ?? "").trim();
  const capital = number(metadata.capital, -1);

  if (
    !businessName ||
    !tradeName ||
    gstin.length !== 15 ||
    !state ||
    !/^\d{2}$/.test(stateCode) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(periodStart) ||
    capital < 0
  ) {
    return null;
  }

  return { businessName, tradeName, gstin, state, stateCode, periodStart, capital };
}

export async function loadLiveState(
  client: SupabaseClient,
  user: User,
): Promise<DemoState | null> {
  let membershipResult = await client
    .from("workspace_members")
    .select("workspace_id, role")
    .eq("user_id", user.id)
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (membershipResult.error) throw membershipResult.error;

  if (!membershipResult.data) {
    const pendingInvitation = await client
      .from("workspace_members")
      .select("id")
      .eq("user_id", user.id)
      .eq("status", "invited")
      .limit(1)
      .maybeSingle();
    if (pendingInvitation.error) throw pendingInvitation.error;
    if (pendingInvitation.data) return null;

    const removedMembership = await client
      .from("workspace_members")
      .select("id")
      .eq("user_id", user.id)
      .eq("status", "removed")
      .limit(1)
      .maybeSingle();
    if (removedMembership.error) throw removedMembership.error;
    if (removedMembership.data) return null;

    const details = metadataFor(user);
    if (!details) return null;

    const { data: workspaceId, error } = await client.rpc("create_workspace", {
      p_name: details.tradeName,
      p_legal_name: details.businessName,
      p_trade_name: details.tradeName,
      p_gstin: details.gstin,
      p_state: details.state,
      p_state_code: details.stateCode,
      p_period_start: details.periodStart,
      p_capital: details.capital,
    });
    if (error) throw error;

    membershipResult = await client
      .from("workspace_members")
      .select("workspace_id, role")
      .eq("user_id", user.id)
      .eq("status", "active")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (membershipResult.error) throw membershipResult.error;
    if (!membershipResult.data && workspaceId) {
      membershipResult.data = { workspace_id: workspaceId, role: "owner" };
    }
  }

  const membership = membershipResult.data as DbRow | null;
  const workspaceId = String(membership?.workspace_id ?? "");
  if (!workspaceId) return null;

  const [
    workspaceResult,
    productsResult,
    listingsResult,
    suppliersResult,
    purchasesResult,
    purchaseLinesResult,
    purchasePaymentsResult,
    inventoryAdjustmentsResult,
    documentsResult,
    ordersResult,
    orderEventsResult,
    payoutChecksResult,
    saleLinesResult,
    chargesResult,
    expensesResult,
    importRowsResult,
    auditResult,
  ] = await Promise.all([
    client.from("workspaces").select("*").eq("id", workspaceId).single(),
    loadWorkspaceRows(client, "products", workspaceId, "sku"),
    loadWorkspaceRows(client, "platform_listings", workspaceId),
    loadWorkspaceRows(client, "suppliers", workspaceId, "name"),
    loadWorkspaceRows(client, "purchases", workspaceId, "purchase_date", false),
    loadWorkspaceRows(client, "purchase_lines", workspaceId),
    loadWorkspaceRows(client, "purchase_payments", workspaceId, "payment_date", false),
    loadWorkspaceRows(client, "inventory_adjustments", workspaceId, "effective_date", false),
    loadWorkspaceRows(client, "sale_documents", workspaceId, "document_date", false),
    loadWorkspaceRows(client, "orders", workspaceId, "order_date", false),
    loadWorkspaceRows(client, "order_events", workspaceId, "created_at", false),
    loadWorkspaceRows(client, "payout_checks", workspaceId, "created_at", false),
    loadWorkspaceRows(client, "sale_lines", workspaceId),
    loadWorkspaceRows(client, "sale_charges", workspaceId),
    loadWorkspaceRows(client, "expenses", workspaceId, "expense_date", false),
    loadWorkspaceRows(client, "import_rows", workspaceId, "created_at", false),
    client.from("audit_logs").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(100),
  ]);

  const inventoryAdjustmentsMigrationPending = Boolean(
    inventoryAdjustmentsResult.error &&
    ["42P01", "PGRST205"].includes(inventoryAdjustmentsResult.error.code ?? ""),
  );
  const orderLifecycleMigrationPending = [ordersResult, orderEventsResult].some(
    (result) => Boolean(result.error && ["42P01", "PGRST205"].includes(result.error.code ?? "")),
  );

  for (const result of [
    workspaceResult,
    productsResult,
    listingsResult,
    suppliersResult,
    purchasesResult,
    purchaseLinesResult,
    purchasePaymentsResult,
    ...(inventoryAdjustmentsMigrationPending ? [] : [inventoryAdjustmentsResult]),
    documentsResult,
    ...(orderLifecycleMigrationPending ? [] : [ordersResult, orderEventsResult]),
    saleLinesResult,
    chargesResult,
    expensesResult,
    importRowsResult,
    auditResult,
  ]) {
    if (result.error) throw result.error;
  }

  const workspace = workspaceResult.data as DbRow;
  const listings = rows(listingsResult.data);
  const products: Product[] = rows(productsResult.data).map((product) => ({
    id: String(product.id),
    sku: String(product.sku ?? ""),
    name: String(product.name ?? ""),
    category: String(product.category ?? "Other") as Product["category"],
    hsn: String(product.hsn ?? ""),
    gstRate: number(product.gst_rate),
    purchasePrice: number(product.purchase_price),
    sellingPrice: number(product.selling_price),
    minStock: number(product.min_stock),
    status: String(product.status ?? "active") as Product["status"],
    listings: listings
      .filter((listing) => listing.product_id === product.id)
      .map((listing) => ({
        platform: platform(listing.platform),
        platformSku: String(listing.platform_sku ?? ""),
        platformDescription: String(listing.platform_description ?? ""),
        status: String(listing.status ?? "active") as "active" | "inactive",
      })),
  }));

  const suppliers: Supplier[] = rows(suppliersResult.data).map((supplier) => ({
    id: String(supplier.id),
    name: String(supplier.name ?? ""),
    area: String(supplier.area ?? ""),
    contact: String(supplier.contact ?? ""),
    supplyType: String(supplier.supply_type ?? "product") as Supplier["supplyType"],
    status: String(supplier.status ?? "active") as Supplier["status"],
  }));

  const purchaseLines = rows(purchaseLinesResult.data);
  const purchases: Purchase[] = rows(purchasesResult.data).map((purchase) => ({
    id: String(purchase.id),
    date: String(purchase.purchase_date),
    invoiceNo: String(purchase.invoice_no ?? "Nil"),
    supplierId: String(purchase.supplier_id ?? ""),
    paymentMode: paymentMode(purchase.payment_mode),
    legacyPaidAmount: number(purchase.legacy_paid_amount),
    lines: purchaseLines
      .filter((line) => line.purchase_id === purchase.id)
      .map((line) => ({
        id: String(line.id),
        productId: String(line.product_id),
        description: String(line.description ?? ""),
        qty: number(line.qty),
        unitCost: number(line.unit_cost),
        taxable: line.taxable == null ? number(line.total) : number(line.taxable),
        gstRate: number(line.gst_rate),
        gstAmount: number(line.gst_amount),
        gstTreatment: String(line.gst_treatment ?? "added") as "added" | "included" | "none",
        total: number(line.total),
      })),
  }));

  const purchasePayments: PurchasePayment[] = rows(purchasePaymentsResult.data).map((payment) => ({
    id: String(payment.id),
    purchaseId: String(payment.purchase_id),
    amount: number(payment.amount),
    paymentDate: String(payment.payment_date),
    method: paymentMode(payment.payment_method),
    reference: payment.reference ? String(payment.reference) : undefined,
    notes: payment.notes ? String(payment.notes) : undefined,
    status: payment.status === "reversed" ? "reversed" : "posted",
    idempotencyKey: payment.idempotency_key ? String(payment.idempotency_key) : undefined,
    reversedAt: payment.reversed_at ? String(payment.reversed_at) : undefined,
    reversalReason: payment.reversal_reason ? String(payment.reversal_reason) : undefined,
  }));

  const inventoryAdjustments: InventoryAdjustment[] = rows(inventoryAdjustmentsResult.data).map((adjustment) => ({
    id: String(adjustment.id),
    productId: String(adjustment.product_id),
    date: String(adjustment.effective_date),
    quantityDelta: number(adjustment.quantity_delta),
    unitCost: number(adjustment.unit_cost),
    reason: String(adjustment.reason ?? ""),
    notes: adjustment.notes ? String(adjustment.notes) : undefined,
  }));

  const saleLineRows = rows(saleLinesResult.data);
  const chargeRows = rows(chargesResult.data);
  const linesByDocument = (documentId: unknown): SaleLine[] =>
    saleLineRows
      .filter((line) => line.sale_document_id === documentId)
      .map((line) => ({
        id: String(line.id),
        productId: String(line.product_id),
        description: String(line.description ?? ""),
        hsn: String(line.hsn ?? ""),
        qty: number(line.qty),
        gross: number(line.gross),
        discount: number(line.discount),
        taxable: number(line.taxable),
        taxRate: number(line.tax_rate),
        cgst: number(line.cgst),
        sgst: number(line.sgst),
        igst: number(line.igst),
        total: number(line.total),
      }));
  const chargesByDocument = (documentId: unknown): SaleCharge[] =>
    chargeRows
      .filter((charge) => charge.sale_document_id === documentId)
      .map((charge) => ({
        id: String(charge.id),
        label: String(charge.label ?? ""),
        hsn: String(charge.hsn ?? ""),
        gross: number(charge.gross),
        taxable: number(charge.taxable),
        taxRate: number(charge.tax_rate),
        cgst: number(charge.cgst),
        sgst: number(charge.sgst),
        igst: number(charge.igst),
        total: number(charge.total),
      }));
  const saleDocuments: SaleDocument[] = rows(documentsResult.data).map((document) => ({
    id: String(document.id),
    type: String(document.type ?? "invoice") as SaleDocument["type"],
    documentNumber: String(document.document_number ?? ""),
    documentDate: String(document.document_date),
    orderId: String(document.order_id ?? ""),
    orderDate: String(document.order_date ?? document.document_date),
    platform: platform(document.platform),
    customerState: String(document.customer_state ?? ""),
    buyerType: (document.buyer_type === "b2b" || document.buyer_type === "b2c") ? document.buyer_type : "unknown",
    buyerGstin: document.buyer_gstin ? String(document.buyer_gstin) : undefined,
    placeOfSupplyCode: String(document.place_of_supply_code ?? ""),
    taxType: String(document.tax_type ?? "igst") as SaleDocument["taxType"],
    status: String(document.status ?? "issued") as SaleDocument["status"],
    paymentStatus: String(document.payment_status ?? "pending") as SaleDocument["paymentStatus"],
    settlementStatus: String(document.settlement_status ?? "not_settled") as SaleDocument["settlementStatus"],
    stockReturnStatus: String(document.stock_return_status ?? "not_applicable") as SaleDocument["stockReturnStatus"],
    stockReturnDate: document.stock_return_date ? String(document.stock_return_date) : undefined,
    refundDate: document.refund_date ? String(document.refund_date) : undefined,
    originalDocumentId: document.original_document_id ? String(document.original_document_id) : undefined,
    originalDocumentNumber: document.original_document_number ? String(document.original_document_number) : undefined,
    notes: document.notes ? String(document.notes) : undefined,
    lines: linesByDocument(document.id),
    charges: chargesByDocument(document.id),
  }));

  const orderEventRows = rows(orderEventsResult.data);
  const orders: LifecycleOrder[] = rows(ordersResult.data).map((row) => ({
    id:String(row.id),orderReference:String(row.order_reference),platform:platform(row.platform),productId:String(row.product_id),quantity:number(row.quantity),grossUnitPrice:number(row.gross_unit_price),discount:number(row.discount),orderDate:String(row.order_date),customerState:String(row.customer_state ?? ""),placeOfSupplyCode:String(row.place_of_supply_code ?? ""),status:String(row.status) as LifecycleOrder["status"],shippedDate:row.shipped_date?String(row.shipped_date):undefined,deliveredDate:row.delivered_date?String(row.delivered_date):undefined,paidDate:row.paid_date?String(row.paid_date):undefined,receivedAmount:row.received_amount==null?undefined:number(row.received_amount),platformAdjustment:number(row.platform_adjustment),returnFee:row.return_fee==null?undefined:number(row.return_fee),returnReceivedDate:row.return_received_date?String(row.return_received_date):undefined,returnResellable:row.return_resellable==null?undefined:Boolean(row.return_resellable),returnWriteoffCost:row.return_writeoff_cost==null?undefined:number(row.return_writeoff_cost),creditNoteId:row.credit_note_document_id?String(row.credit_note_document_id):undefined,refundDate:row.refund_date?String(row.refund_date):undefined,refundAmount:row.refund_amount==null?undefined:number(row.refund_amount),events:sortLifecycleEvents(orderEventRows.filter(e=>e.order_id===row.id).map(e=>({id:String(e.id),status:String(e.status) as LifecycleOrder["status"],eventDate:String(e.event_date),amount:e.amount==null?undefined:number(e.amount),note:e.note?String(e.note):undefined,createdAt:String(e.created_at)})))
  }));

  const expenses: Expense[] = rows(expensesResult.data).map((expense) => ({
    id: String(expense.id),
    date: String(expense.expense_date),
    type: String(expense.expense_type ?? ""),
    description: String(expense.description ?? ""),
    amount: number(expense.amount),
    paymentMode: paymentMode(expense.payment_mode),
    includeInCashFlow: Boolean(expense.include_in_cash_flow),
    paymentStatus: ["paid", "unpaid", "settlement"].includes(String(expense.payment_status))
      ? String(expense.payment_status) as Expense["paymentStatus"] : undefined,
    paymentDate: expense.payment_date ? String(expense.payment_date) : undefined,
  }));

  const importRows: ImportRow[] = rows(importRowsResult.data).map((row) => {
    const payload = jsonObject(row.raw_payload);
  return {
      id: String(row.id),
      batchId: String(row.batch_id),
      sourceLineNo: number(row.source_line_no, 1),
      platform: platform(row.platform),
      platformOrderId: String(row.platform_order_id ?? ""),
      platformSku: String(row.platform_sku ?? ""),
      description: String(row.description ?? ""),
      hsn: String(row.hsn ?? ""),
      qty: number(row.qty, 1),
      gross: number(row.gross),
      discount: number(row.discount),
      taxable: number(row.taxable),
      tax: number(row.tax),
      total: number(row.total),
      suggestedProductId: String(row.suggested_product_id ?? ""),
      mappedProductId: row.mapped_product_id ? String(row.mapped_product_id) : undefined,
      confidence: number(row.confidence),
      status: String(row.status ?? "needs_review") as ImportRow["status"],
      issues: jsonArray(row.issues).map(String),
      documentDate: payload.documentDate ? String(payload.documentDate) : undefined,
      orderDate: payload.orderDate ? String(payload.orderDate) : undefined,
      customerState: payload.customerState ? String(payload.customerState) : undefined,
      placeOfSupplyCode: payload.placeOfSupplyCode ? String(payload.placeOfSupplyCode) : undefined,
      taxType: payload.taxType as ImportRow["taxType"],
    };
  });

  const audit = rows(auditResult.data).map((entry) => {
    const operation = String(entry.action ?? "activity").toLowerCase();
    const verb = operation === "insert" ? "Created" : operation === "update" ? "Updated" : operation === "delete" ? "Deleted" : "Changed";
    const entity = String(entry.entity_type ?? "workspace record").replaceAll("_", " ");
    const entityId = entry.entity_id ? ` · ${String(entry.entity_id)}` : "";
    return {
      id: String(entry.id),
      at: String(entry.created_at),
      actor: String(entry.actor_email ?? "Workspace member"),
      action: `${verb} ${entity}`,
      detail: `${verb} ${entity}${entityId}`,
    };
  });
  const settings = jsonObject(workspace.settings);

  return {
    workspace: {
      id: workspaceId,
      name: String(workspace.name ?? "Workspace"),
      legalName: String(workspace.legal_name ?? ""),
      tradeName: String(workspace.trade_name ?? ""),
      gstin: String(workspace.gstin ?? ""),
      state: String(workspace.state ?? "West Bengal"),
      stateCode: String(workspace.state_code ?? "19"),
      periodStart: String(workspace.period_start),
      capital: number(workspace.capital),
      isDemo: false,
      sellingPlatform: String(workspace.selling_platform ?? "Meesho") as DemoState["workspace"]["sellingPlatform"],
      settings,
    },
    role: String(membership?.role ?? "owner") as Role,
    products,
    suppliers,
    purchases,
    purchasePayments,
    inventoryAdjustments,
    inventoryAdjustmentsAvailable: !inventoryAdjustmentsMigrationPending,
    saleDocuments,
    orders,
    payoutChecks: rows(payoutChecksResult.data).map(r=>({id:String(r.id),platform:platform(r.platform),periodStart:String(r.period_start),periodEnd:String(r.period_end),expectedTotal:number(r.expected_total),actualTotal:number(r.actual_total),difference:number(r.difference),orderIds:jsonArray(r.order_ids).map(String),note:r.note?String(r.note):undefined,createdAt:String(r.created_at)})),
    expenses,
    importRows,
    audit,
  };
}

export function emptyLiveState(): DemoState {
  return {
    workspace: {
      id: "",
      name: "Loading workspace",
      legalName: "",
      tradeName: "",
      gstin: "",
      state: "West Bengal",
      stateCode: "19",
      periodStart: "1970-01-01",
      capital: 0,
      isDemo: false,
      settings: { filing_frequency: "quarterly" },
    },
    role: "owner",
    products: [],
    suppliers: [],
    purchases: [],
    purchasePayments: [],
    inventoryAdjustments: [],
    inventoryAdjustmentsAvailable: false,
    saleDocuments: [],
    orders: [],
    payoutChecks: [],
    expenses: [],
    importRows: [],
    audit: [],
  };
}
