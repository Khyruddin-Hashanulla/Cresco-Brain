export type WorkspaceRole = "owner" | "staff" | "ca";
export type PlatformRole = "customer" | "admin";
export type Role = WorkspaceRole;

export type TaxType = "igst" | "cgst_sgst" | "exempt";

export type DocumentType = "invoice" | "credit_note";

export type DocumentStatus = "draft" | "issued" | "cancelled";

export type PaymentStatus = "pending" | "paid" | "partial" | "refunded";

export type SettlementStatus = "not_settled" | "pending" | "settled" | "partial";

export type StockReturnStatus = "not_applicable" | "pending" | "received" | "not_returned";
export type LifecycleOrderStatus = "ordered" | "shipped" | "delivered" | "paid" | "cancelled" | "return_customer" | "return_rto" | "return_received" | "resellable" | "not_resellable";
export interface LifecycleOrder { id:string; orderReference:string; platform:Platform; productId:string; quantity:number; grossUnitPrice:number; discount:number; orderDate:string; customerState:string; placeOfSupplyCode:string; status:LifecycleOrderStatus; shippedDate?:string; deliveredDate?:string; paidDate?:string; receivedAmount?:number; platformAdjustment:number; returnFee?:number; returnReceivedDate?:string; returnResellable?:boolean; returnWriteoffCost?:number; creditNoteId?:string; refundDate?:string; refundAmount?:number; events:{id:string;status:LifecycleOrderStatus;eventDate:string;amount?:number;note?:string;createdAt:string}[]; }

export type Platform = "Meesho" | "Amazon" | "Flipkart" | "Website" | "Offline";
export const SELLING_PLATFORMS = ["Meesho", "Amazon", "Flipkart", "Shopify", "Own website", "Other"] as const;
export type SellingPlatform = (typeof SELLING_PLATFORMS)[number];

export const PRODUCT_CATEGORIES = [
  "Appliances",
  "Automotive & Motorcycle",
  "Baby & Kids",
  "Bags & Luggage",
  "Beauty & Personal Care",
  "Books & Stationery",
  "Clothing & Fashion",
  "Computers & Accessories",
  "Electronics",
  "Food & Grocery",
  "Furniture",
  "Garden & Outdoor",
  "Health & Wellness",
  "Home & Kitchen",
  "Home Decor",
  "Jewellery & Accessories",
  "Music & Instruments",
  "Office Supplies",
  "Pet Supplies",
  "Shoes & Footwear",
  "Sports & Outdoors",
  "Tools & Home Improvement",
  "Toys & Games",
  "Watches",
  "Other",
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number] | "Kitchen" | "Jewellery";

export interface PricingDefaults {
  platform: SellingPlatform;
  commissions: Record<SellingPlatform, number>;
  gstPercent: number | null;
  returnLossPercent: number | null;
  returnChargePerProduct: number | null;
  deliveryHomeToHub: number | null;
  transportCost: number | null;
  packagingCost: number | null;
  adsCost?: number | null;
  targetProfitPercent: number | null;
  openingCash: number | null;
  minStock: number | null;
}

export type CaWorkflowTaskStatus = "needs_records" | "ready_for_review" | "ca_reviewed" | "draft_ready" | "reconciled" | "filed";
export type CaWorkflowTaskKey = "source_records" | "gstr1" | "gstr2b" | "gstr3b";

export interface CaWorkflowTask {
  status: CaWorkflowTaskStatus;
  reference: string;
  completedDate: string;
  reviewer: string;
  paymentReference: string;
  evidenceUrl: string;
}

export interface CaPeriodWorkflow {
  source_records: CaWorkflowTask;
  gstr1: CaWorkflowTask;
  gstr2b: CaWorkflowTask;
  gstr3b: CaWorkflowTask;
}

export interface WorkspaceSettings {
  filing_frequency?: "monthly" | "quarterly";
  pricing_defaults?: PricingDefaults;
  pricing_defaults_prompt_pending?: boolean;
  ca_period_workflows?: Record<string, CaPeriodWorkflow>;
  cash_additions?: CashAddition[];
  [key: string]: unknown;
}

export type CashAdditionSource = "Owner contribution" | "Cash transfer" | "Other cash received";

export interface CashAddition {
  id: string;
  date: string;
  amount: number;
  source: CashAdditionSource;
  paymentMode: PurchasePaymentMethod;
  note?: string;
}

export type NewCashAdditionInput = Omit<CashAddition, "id">;

export type ProductStatus = "active" | "inactive" | "discontinued";

export type SupplierStatus = "active" | "inactive";

export type ImportStatus = "needs_review" | "ready" | "imported" | "ignored";

export interface Workspace {
  id: string;
  name: string;
  legalName: string;
  tradeName: string;
  gstin: string;
  state: string;
  stateCode: string;
  periodStart: string;
  capital: number;
  isDemo: boolean;
  sellingPlatform?: SellingPlatform;
  settings?: WorkspaceSettings;
}

export interface PlatformListing {
  platform: Platform;
  platformSku: string;
  platformDescription: string;
  status: "active" | "inactive";
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: ProductCategory;
  hsn: string;
  gstRate: number;
  purchasePrice: number;
  sellingPrice: number;
  minStock: number;
  status: ProductStatus;
  listings: PlatformListing[];
}

export interface Supplier {
  id: string;
  name: string;
  area: string;
  contact: string;
  supplyType: "Product" | "Packaging" | "Other";
  status: SupplierStatus;
}

export interface PurchaseLine {
  id: string;
  productId: string;
  description: string;
  qty: number;
  unitCost: number;
  taxable?: number;
  gstRate?: number;
  gstAmount?: number;
  gstTreatment?: "added" | "included" | "none";
  total: number;
}

export type PurchasePaymentMethod = "Cash" | "UPI" | "Bank Transfer" | "NEFT / RTGS / IMPS" | "Cheque" | "Other";

export type PurchasePaymentStatus = "posted" | "reversed";

export type PurchaseBillStatus = "paid" | "pending" | "partial";

export interface Purchase {
  id: string;
  date: string;
  invoiceNo: string;
  supplierId: string;
  paymentMode: PurchasePaymentMethod;
  legacyPaidAmount?: number;
  lines: PurchaseLine[];
}

export interface PurchasePayment {
  id: string;
  purchaseId: string;
  amount: number;
  paymentDate: string;
  method: PurchasePaymentMethod;
  reference?: string;
  notes?: string;
  status: PurchasePaymentStatus;
  idempotencyKey?: string;
  reversedAt?: string;
  reversalReason?: string;
}

export interface InventoryAdjustment {
  id: string;
  productId: string;
  date: string;
  quantityDelta: number;
  unitCost: number;
  reason: string;
  notes?: string;
}

export interface NewInventoryAdjustmentInput {
  productId: string;
  date: string;
  quantityDelta: number;
  unitCost: number;
  reason: string;
  notes?: string;
}

export interface NewPurchaseLineInput {
  productId: string;
  qty: number;
  unitCost: number;
  gstRate: number;
  gstTreatment: "added" | "included" | "none";
  taxable?: number;
  gstAmount?: number;
  total?: number;
}

export interface NewPurchaseInitialPayment {
  amount: number;
  paymentDate: string;
  method: PurchasePaymentMethod;
  reference?: string;
  notes?: string;
}

export interface NewPurchaseInput {
  supplierId: string;
  invoiceNo: string;
  date: string;
  lines: NewPurchaseLineInput[];
  initialPayment?: NewPurchaseInitialPayment;
}

export interface NewPurchasePaymentInput {
  purchaseId: string;
  amount: number;
  paymentDate: string;
  method: PurchasePaymentMethod;
  reference?: string;
  notes?: string;
  idempotencyKey: string;
}

export interface UpdatePurchasePaymentInput {
  amount: number;
  paymentDate: string;
  method: PurchasePaymentMethod;
  reference?: string;
  notes?: string;
}

export interface SaleLine {
  id: string;
  productId: string;
  description: string;
  hsn: string;
  qty: number;
  gross: number;
  discount: number;
  taxable: number;
  taxRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export interface SaleCharge {
  id: string;
  label: string;
  hsn: string;
  gross: number;
  taxable: number;
  taxRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export type BuyerType = "b2b" | "b2c" | "unknown";

export interface SaleDocument {
  id: string;
  type: DocumentType;
  documentNumber: string;
  documentDate: string;
  orderId: string;
  orderDate: string;
  platform: Platform;
  customerState: string;
  buyerType?: BuyerType;
  buyerGstin?: string;
  placeOfSupplyCode: string;
  taxType: TaxType;
  status: DocumentStatus;
  paymentStatus: PaymentStatus;
  settlementStatus: SettlementStatus;
  originalDocumentId?: string;
  originalDocumentNumber?: string;
  stockReturnStatus: StockReturnStatus;
  stockReturnDate?: string;
  refundDate?: string;
  notes?: string;
  lines: SaleLine[];
  charges: SaleCharge[];
}

export interface PayoutCheck {id:string;platform:Platform;periodStart:string;periodEnd:string;expectedTotal:number;actualTotal:number;difference:number;orderIds:string[];note?:string;createdAt:string;}

export type ExpensePaymentStatus = "paid" | "unpaid" | "settlement";

export interface NewExpenseInput {
  date: string;
  type: string;
  description: string;
  amount: number;
  paymentMode: PurchasePaymentMethod;
  paymentStatus?: ExpensePaymentStatus;
  paymentDate?: string;
}

export interface Expense {
  id: string;
  date: string;
  type: string;
  description: string;
  amount: number;
  paymentMode: PurchasePaymentMethod;
  includeInCashFlow: boolean;
  paymentStatus?: ExpensePaymentStatus;
  paymentDate?: string;
}

export interface ImportRow {
  id: string;
  batchId: string;
  sourceLineNo?: number;
  platform: Platform;
  platformOrderId: string;
  platformSku: string;
  description: string;
  hsn: string;
  qty: number;
  gross: number;
  discount: number;
  taxable: number;
  tax: number;
  total: number;
  suggestedProductId: string;
  mappedProductId?: string;
  confidence: number;
  status: ImportStatus;
  issues: string[];
  documentDate?: string;
  orderDate?: string;
  customerState?: string;
  placeOfSupplyCode?: string;
  taxType?: TaxType;
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  detail: string;
}

export interface DemoState {
  workspace: Workspace;
  role: Role;
  products: Product[];
  suppliers: Supplier[];
  purchases: Purchase[];
  purchasePayments: PurchasePayment[];
  inventoryAdjustments: InventoryAdjustment[];
  inventoryAdjustmentsAvailable?: boolean;
  saleDocuments: SaleDocument[];
  orders: LifecycleOrder[];
  payoutChecks: PayoutCheck[];
  expenses: Expense[];
  importRows: ImportRow[];
  audit: AuditEntry[];
}
