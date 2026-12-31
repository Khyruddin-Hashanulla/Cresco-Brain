"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { DEMO_STATE } from "@/lib/demo-data";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isDemoMode } from "@/lib/supabase/config";
import { emptyLiveState, loadLiveState } from "@/lib/supabase/live-data";
import { persistLiveChanges } from "@/lib/supabase/persist-live-changes";
import {
  isValidIsoDate,
  makeSaleLine,
  purchaseOutstanding,
  purchasePaymentFits,
  getStockForProduct,
  getAverageRecordedUnitCost,
  latestPurchaseOrAdjustmentDate,
  round2,
} from "@/lib/accounting";
import { isReadOnly } from "@/lib/permissions";
import { initialCreditStockStatus, isMarketplacePlatform, matchingOrder, validateCreditNote, validateNewSale, type NewSaleInput } from "@/lib/sale-invoices";
import { makeExpense, markExpensePaid as applyExpensePayment, validateExpense } from "@/lib/expense-workflow";
import { isProvisionalPurchaseReference } from "@/lib/purchase-reference";
import { canApplySaleDate, makeSaleOrder, validateSaleOrder, type SaleOrderInput } from "@/lib/sale-workflow";
import { canRecordUnbilledOrderRefund, canUndoLifecycleOrder, sortLifecycleEvents } from "@/lib/order-lifecycle";
import { todayLocalDate } from "@/lib/returns";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Session } from "@supabase/supabase-js";
import type {
  DemoState,
  CaPeriodWorkflow,
  CaWorkflowTaskKey,
  LifecycleOrder,
  LifecycleOrderStatus,
  NewCashAdditionInput,
  PayoutCheck,
  PricingDefaults,
  ProductCategory,
  ImportRow,
  NewExpenseInput,
  NewPurchaseInput,
  NewPurchasePaymentInput,
  NewInventoryAdjustmentInput,
  PurchasePayment,
  PurchasePaymentMethod,
  SaleDocument,
  SettlementStatus,
  StockReturnStatus,
  SupplierStatus,
  UpdatePurchasePaymentInput,
} from "@/lib/types";

const STORAGE_KEY = "cresco.demo.v1";

type NewProductInput = {
  sku: string;
  name: string;
  category: ProductCategory;
  hsn: string;
  gstRate: number;
  purchasePrice: number;
  sellingPrice: number;
  minStock: number;
};

type NewSupplierInput = { name: string; area: string; contact: string; supplyType: "Product" | "Packaging" | "Other" };

type NewCreditNoteInput = {
  originalDocumentId: string;
  documentNumber: string;
  documentDate: string;
  reason?: string;
};

type Role = "owner" | "staff" | "ca";

type DemoStore = {
  state: DemoState;
  hydrated: boolean;
  connectionStatus: "loading" | "demo" | "live" | "signed_out" | "pending_invitation" | "needs_workspace" | "error";
  connectionError: string;
  persistenceError: string;
  signOut: () => Promise<boolean>;
  setRole: (role: Role) => void;
  createProduct: (input: NewProductInput) => boolean;
  createSupplier: (input: NewSupplierInput) => string | null;
  updateSupplier: (supplierId: string, input: NewSupplierInput) => boolean;
  setSupplierStatus: (supplierId: string, status: SupplierStatus) => void;
  updateProduct: (productId: string, input: NewProductInput) => boolean;
  setProductStatus: (productId: string, status: "active" | "inactive") => void;
  recordSale: (input: NewSaleInput) => string | null;
  recordSaleOrders: (inputs: SaleOrderInput[]) => string | null;
  createLifecycleOrder: (input: Omit<LifecycleOrder,"id"|"status"|"events"|"platformAdjustment">, initialStatus?: "ordered"|"shipped") => boolean;
  transitionLifecycleOrder: (id:string,status:LifecycleOrderStatus,date:string,amount?:number) => boolean;
  transitionLifecycleOrders: (ids:string[],status:LifecycleOrderStatus,date:string) => number;
  createLifecycleOrders: (inputs:Omit<LifecycleOrder,"id"|"status"|"events"|"platformAdjustment">[]) => boolean;
  undoLifecycleOrder: (id:string) => boolean;
  savePayoutCheck:(check:Omit<PayoutCheck,"id"|"createdAt">,receivedDate:string, allocations: {id:string; amount:number}[])=>boolean;
  recordPurchase: (input: NewPurchaseInput) => boolean;
  updatePurchaseReference: (purchaseId: string, invoiceNo: string) => boolean;
  recordPurchasePayment: (input: NewPurchasePaymentInput) => boolean;
  recordInventoryAdjustment: (input: NewInventoryAdjustmentInput) => boolean;
  updatePurchasePayment: (paymentId: string, input: UpdatePurchasePaymentInput) => boolean;
  reversePurchasePayment: (paymentId: string, reason: string) => boolean;
  recordExpense: (input: NewExpenseInput) => boolean;
  recordCashAddition: (input: NewCashAdditionInput) => boolean;
  updateExpense: (id: string, input: NewExpenseInput) => boolean;
  markExpensePaid: (id: string, date: string, method: PurchasePaymentMethod) => boolean;
  updateMapping: (rowId: string, productId: string) => void;
  ignoreImportRow: (rowId: string) => void;
  postReadyImports: () => number;
  resetDemo: () => void;
  stageImportRows: (rows: ImportRow[]) => number;
  setCapital: (amount: number, note?: string) => void;
  updateWorkspaceConfiguration: (filingFrequency: "monthly" | "quarterly", periodStart: string) => boolean;
  saveCaPeriodWorkflow: (periodKey: string, workflow: CaPeriodWorkflow) => boolean;
  updatePricingDefaults: (defaults: PricingDefaults) => boolean;
  updateDeliveryDefaults: (delivery: number, payment: number, returnFee: number) => boolean;
  dismissPricingDefaultsPrompt: () => void;
  setSettlementStatus: (documentId: string, status: SettlementStatus) => void;
  recordCreditNote: (input: NewCreditNoteInput) => string | null;
  recordCreditRefund: (documentId: string, refundDate: string) => void;
  recordOrderRefund: (orderId: string, refundDate: string, amount: number) => boolean;
  setStockReturnStatus: (documentId: string, status: StockReturnStatus, receivedDate?: string) => void;
  recordAudit: (action: string, detail: string) => void;
  restoreState: (json: string) => boolean;
  getArchive: () => string;
};

const DemoContext = createContext<DemoStore | null>(null);

function cloneSeed() {
  return structuredClone(DEMO_STATE);
}

function newRecordId(prefix: string) {
  return isDemoMode() ? `${prefix}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}` : crypto.randomUUID();
}

function normalizedImportKeyPart(value: string) {
  return value.trim().toLowerCase();
}

function importRowKey(row: Pick<ImportRow, "platform" | "platformOrderId" | "platformSku">) {
  return `${row.platform}:${normalizedImportKeyPart(row.platformOrderId)}:${normalizedImportKeyPart(row.platformSku)}`;
}

function issuedInvoiceOrderKey(document: Pick<SaleDocument, "platform" | "orderId">) {
  return `${document.platform}:${normalizedImportKeyPart(document.orderId)}`;
}

function currentDocumentOrderExists(documents: SaleDocument[], row: ImportRow) {
  return documents.some((document) => document.notes === `Imported from staging row ${row.id}.` ||
    (document.type === "invoice" && document.status === "issued" &&
      issuedInvoiceOrderKey(document) === `${row.platform}:${normalizedImportKeyPart(row.platformOrderId)}`));
}

function taxTreatmentForPlaceOfSupply(placeCode: string, workspaceCode: string) {
  const place = placeCode.trim().padStart(2, "0");
  const business = workspaceCode.trim().padStart(2, "0");
  return place && business && place === business ? "cgst_sgst" as const : "igst" as const;
}

export function audit(state: DemoState, action: string, detail: string): DemoState["audit"] {
  return [
    {
      id: `audit_${Date.now()}`,
      at: new Date().toISOString(),
      actor: state.role === "owner" ? "Owner" : state.role === "staff" ? "Staff" : "CA reviewer",
      action,
      detail,
    },
    ...state.audit,
  ];
}

function migrateReturnFeesToCash(state: DemoState): DemoState {
  let migrated = 0;
  const expenses = state.expenses.map((expense) => {
    const workflowReturnFee = expense.type === "Return shipping fee" &&
      /^(Customer return|RTO) shipping · /.test(expense.description) &&
      !expense.includeInCashFlow && (!expense.paymentStatus || expense.paymentStatus === "settlement");
    if (!workflowReturnFee) return expense;
    migrated += 1;
    return { ...expense, paymentMode: "Cash" as const, paymentStatus: "paid" as const,
      paymentDate: expense.paymentDate ?? expense.date, includeInCashFlow: true };
  });
  return migrated ? { ...state, expenses, audit: audit(state, "Return fees moved to cash outflow", `${migrated} return fee(s) now reduce estimated closing cash.`) } : state;
}

function isValidState(value: unknown): value is DemoState {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<DemoState>;
  if (!candidate.workspace || typeof candidate.workspace !== "object" || !candidate.workspace.id) {
    return false;
  }
  const requiredArrays = [
    "products",
    "suppliers",
    "purchases",
    "purchasePayments",
    "saleDocuments",
    "expenses",
    "importRows",
    "audit",
  ] as const;
  return requiredArrays.every((key) => Array.isArray(candidate[key]));
}

function loadFromLocalStorage(): DemoState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (isValidState(parsed)) {
        parsed.inventoryAdjustments ??= [];
        parsed.orders ??= [];
        parsed.payoutChecks ??= [];
        return migrateReturnFeesToCash(parsed);
      }
    }
  } catch {
    // Ignore malformed local demo data and keep the seed.
  }
  return null;
}

function saveToLocalStorage(state: DemoState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return "";
  } catch (error) {
    const quota = error instanceof DOMException && (
      error.name === "QuotaExceededError" ||
      error.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
      error.code === 22
    );
    return quota
      ? "Demo browser storage is full. Changes are kept in memory only and will be lost on reload. Export a backup from Settings before reloading."
      : "Demo browser storage could not save changes. Changes are kept in memory only and will be lost on reload. Export a backup from Settings before reloading.";
  }
}

export function DemoProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [state, setState] = useState<DemoState>(() => isDemoMode() ? cloneSeed() : emptyLiveState());
  const [connectionStatus, setConnectionStatus] = useState<DemoStore["connectionStatus"]>("loading");
  const [connectionError, setConnectionError] = useState("");
  const [persistenceError, setPersistenceError] = useState("");
  const stateRef = useRef(state);
  const supabaseRef = useRef<SupabaseClient | null>(null);
  const persistedStateRef = useRef<DemoState | null>(null);
  const queuedStateRef = useRef<DemoState | null>(null);
  const persistenceQueue = useRef<Promise<void>>(Promise.resolve());

  const updateStore = useCallback((updater: (current: DemoState) => DemoState) => {
    const current = stateRef.current;
    const next = updater(current);
    if (next === current) return;
    stateRef.current = next;
    setState(next);
  }, []);

  useEffect(() => {
    if (!hydrated || connectionStatus !== "live" || !supabaseRef.current) return;
    const client = supabaseRef.current;
    let active = true;
    let checking = false;
    const verifyMembership = async () => {
      if (checking || document.visibilityState === "hidden") return;
      checking = true;
      try {
        const workspaceId = stateRef.current.workspace.id;
        const { data: { user } } = await client.auth.getUser();
        if (!user || !workspaceId) return;
        const { data: membership, error } = await client
          .from("workspace_members")
          .select("role")
          .eq("workspace_id", workspaceId)
          .eq("user_id", user.id)
          .eq("status", "active")
          .maybeSingle();
        if (error) throw error;
        if (!active) return;
        if (!membership) {
          const empty = emptyLiveState();
          stateRef.current = empty;
          persistedStateRef.current = null;
          queuedStateRef.current = null;
          setState(empty);
          setConnectionError("Your workspace access has changed. Ask the Owner to restore access or invite you again.");
          setConnectionStatus("needs_workspace");
          return;
        }
        if (membership.role !== stateRef.current.role) {
          const loaded = await loadLiveState(client, user);
          if (!active) return;
          if (!loaded) {
            const empty = emptyLiveState();
            stateRef.current = empty;
            persistedStateRef.current = null;
            queuedStateRef.current = null;
            setState(empty);
            setConnectionStatus("needs_workspace");
            return;
          }
          stateRef.current = loaded;
          persistedStateRef.current = loaded;
          queuedStateRef.current = loaded;
          setState(loaded);
        }
      } catch (error) {
        if (active) setConnectionError(error instanceof Error ? error.message : "Could not refresh workspace access.");
      } finally {
        checking = false;
      }
    };
    const interval = window.setInterval(() => { void verifyMembership(); }, 60000);
    window.addEventListener("focus", verifyMembership);
    document.addEventListener("visibilitychange", verifyMembership);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", verifyMembership);
      document.removeEventListener("visibilitychange", verifyMembership);
    };
  }, [hydrated, connectionStatus, state.workspace.id]);

  useEffect(() => {
    let active = true;

    if (isDemoMode()) {
      queueMicrotask(() => {
        if (!active) return;
        const persistedState = loadFromLocalStorage();
        const next = persistedState ?? cloneSeed();
        next.workspace.isDemo = true;
        stateRef.current = next;
        setState(next);
        setConnectionStatus("demo");
        setHydrated(true);
      });
      return () => { active = false; };
    }

    let client: SupabaseClient;
    try {
      client = createSupabaseBrowserClient();
      supabaseRef.current = client;
      // Legacy local demo data must never be read or shown in live mode.
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // The live data source remains Supabase if browser storage is unavailable.
      }
    } catch (error) {
      queueMicrotask(() => {
        if (!active) return;
        setConnectionError(error instanceof Error ? error.message : "Supabase configuration is invalid.");
        setConnectionStatus("error");
        setHydrated(true);
      });
      return () => { active = false; };
    }

    let initialAuthResolved = false;
    let currentUserId: string | null | undefined;
    let authRequest = 0;
    let hydrationFinished = false;
    const connectionDeadline = window.setTimeout(() => {
      if (!active || hydrationFinished) return;
      setConnectionError("Supabase did not finish restoring your session and ledger. Check your connection, then reload.");
      setConnectionStatus("error");
      setHydrated(true);
    }, 20000);
    const hydrateSession = async (session: Session | null, request: number) => {
      if (!active) return;
      if (!session?.user) {
        if (request === authRequest) hydrationFinished = true;
        const empty = emptyLiveState();
        stateRef.current = empty;
        persistedStateRef.current = null;
        queuedStateRef.current = null;
        setState(empty);
        setConnectionError("");
        setConnectionStatus("signed_out");
        setHydrated(true);
        return;
      }

      setConnectionStatus("loading");
      setConnectionError("");
      try {
        const loaded = await loadLiveState(client, session.user);
        if (!active || request !== authRequest) return;
        if (!loaded) {
          const { data: pendingInvitation } = await client
            .from("workspace_members")
            .select("id")
            .eq("user_id", session.user.id)
            .eq("status", "invited")
            .limit(1)
            .maybeSingle();
          if (!active || request !== authRequest) return;
          const empty = emptyLiveState();
          stateRef.current = empty;
          persistedStateRef.current = null;
          queuedStateRef.current = null;
          setState(empty);
          setConnectionStatus(pendingInvitation ? "pending_invitation" : "needs_workspace");
        } else {
          const next = migrateReturnFeesToCash(loaded);
          stateRef.current = next;
          persistedStateRef.current = loaded;
          queuedStateRef.current = loaded;
          setState(next);
          setConnectionStatus("live");
        }
      } catch (error) {
        if (!active || request !== authRequest) return;
        const empty = emptyLiveState();
        stateRef.current = empty;
        setState(empty);
        setConnectionError(error instanceof Error ? error.message : "Could not load your Supabase workspace.");
        setConnectionStatus("error");
      } finally {
        if (active && request === authRequest) {
          hydrationFinished = true;
          window.clearTimeout(connectionDeadline);
          setHydrated(true);
        }
      }
    };

    const acceptAuthSession = (session: Session | null) => {
      const userId = session?.user.id ?? null;
      if (currentUserId === userId && userId !== null) return;
      currentUserId = userId;
      void hydrateSession(session, ++authRequest);
    };

    const { data: authListener } = client.auth.onAuthStateChange((_event, session) => {
      // Defer Supabase reads until its auth callback releases the internal lock.
      initialAuthResolved = true;
      queueMicrotask(() => { void acceptAuthSession(session); });
    });

    // INITIAL_SESSION is normally emitted immediately. getSession is a fallback
    // for clients where that event was missed; the guard prevents double hydration.
    const fallbackTimer = window.setTimeout(() => {
      if (initialAuthResolved || !active) return;
      void client.auth.getSession().then(({ data, error }) => {
        if (!active || initialAuthResolved) return;
        if (error) {
          hydrationFinished = true;
          window.clearTimeout(connectionDeadline);
          setConnectionError(error.message);
          setConnectionStatus("error");
          setHydrated(true);
          return;
        }
        initialAuthResolved = true;
        void acceptAuthSession(data.session);
      });
    }, 1200);

    return () => {
      active = false;
      window.clearTimeout(fallbackTimer);
      window.clearTimeout(connectionDeadline);
      authListener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!hydrated || !isDemoMode() || connectionStatus !== "demo") return;
    const error = saveToLocalStorage(state);
    queueMicrotask(() => setPersistenceError(error));
  }, [hydrated, state, connectionStatus]);

  useEffect(() => {
    if (!hydrated || connectionStatus !== "live" || !supabaseRef.current) return;
    const previous = queuedStateRef.current ?? persistedStateRef.current;
    if (!previous || previous === state) return;
    queuedStateRef.current = state;
    const client = supabaseRef.current;
    persistenceQueue.current = persistenceQueue.current
      .catch(() => undefined)
      .then(async () => {
        // Always diff against what the database successfully persisted. If an
        // earlier queued write failed, this retries its changes along with the
        // latest state instead of silently skipping them.
        const persisted = persistedStateRef.current;
        if (!persisted) throw new Error("Your Supabase workspace is not ready to save changes.");
        await persistLiveChanges(client, persisted, state);
        persistedStateRef.current = state;
        if (queuedStateRef.current === state) setConnectionError("");
      })
      .catch((error: unknown) => {
        if (queuedStateRef.current === state) {
          queuedStateRef.current = persistedStateRef.current;
          if (stateRef.current === state && persistedStateRef.current) {
            stateRef.current = persistedStateRef.current;
            setState(persistedStateRef.current);
          }
        }
        setConnectionError(error instanceof Error ? error.message : "Could not save changes to Supabase.");
      });
  }, [hydrated, state, connectionStatus]);

  const setRole = useCallback((role: Role) => {
    if (!isDemoMode()) return;
    updateStore((current) => ({
      ...current,
      role,
      audit: audit(current, "Role switched", `Demo view changed to ${role}.`),
    }));
  }, [updateStore]);

  const signOut = useCallback(async () => {
    if (isDemoMode()) return false;
    const client = supabaseRef.current;
    if (!client) return false;
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) {
      setConnectionError(error.message);
      return false;
    }
    setConnectionError("");
    setConnectionStatus("signed_out");
    return true;
  }, []);

  const createProduct = useCallback((input: NewProductInput) => {
    const current = stateRef.current;
    if (isReadOnly(current.role) || current.products.some((product) => product.sku.toLowerCase() === input.sku.trim().toLowerCase())) {
      return false;
    }
    updateStore((latest) => {
      if (isReadOnly(latest.role) || latest.products.some((product) => product.sku.toLowerCase() === input.sku.trim().toLowerCase())) {
        return latest;
      }
      const product = {
        id: newRecordId("product"),
        sku: input.sku.trim(),
        name: input.name.trim(),
        category: input.category,
        hsn: input.hsn.trim(),
        gstRate: input.gstRate / 100,
        purchasePrice: round2(input.purchasePrice),
        sellingPrice: round2(input.sellingPrice),
        minStock: input.minStock,
        status: "active" as const,
        listings: [],
      };
      return {
        ...latest,
        products: [...latest.products, product],
        audit: audit(latest, "Product created", `${product.sku} · ${product.name} added to the product master.`),
      };
    });
    return true;
  }, [updateStore]);

  const createSupplier = useCallback((input: NewSupplierInput) => {
    const current = stateRef.current;
    const name = input.name.trim();
    const duplicate = (suppliers: typeof current.suppliers, excludeId?: string) =>
      suppliers.some(
        (supplier) =>
          supplier.id !== excludeId &&
          supplier.name.trim().toLowerCase() === name.toLowerCase(),
      );
    if (isReadOnly(current.role) || !name || duplicate(current.suppliers)) return null;
    const supplierId = newRecordId("supplier");
    updateStore((latest) => {
      if (isReadOnly(latest.role) || duplicate(latest.suppliers)) return latest;
      const supplier = { id: supplierId, ...input, name, area: input.area.trim(), contact: input.contact.trim(), status: "active" as const };
      return { ...latest, suppliers: [...latest.suppliers, supplier], audit: audit(latest, "Supplier created", `${supplier.name} added to the supplier directory.`) };
    });
    return supplierId;
  }, [updateStore]);

  const updateSupplier = useCallback((supplierId: string, input: NewSupplierInput) => {
    const current = stateRef.current;
    const name = input.name.trim();
    const duplicate = (suppliers: typeof current.suppliers) =>
      suppliers.some(
        (supplier) =>
          supplier.id !== supplierId &&
          supplier.name.trim().toLowerCase() === name.toLowerCase(),
      );
    if (
      isReadOnly(current.role) ||
      !name ||
      !current.suppliers.some((supplier) => supplier.id === supplierId) ||
      duplicate(current.suppliers)
    ) {
      return false;
    }
    updateStore((latest) => {
      if (isReadOnly(latest.role) || duplicate(latest.suppliers)) return latest;
      return {
        ...latest,
        suppliers: latest.suppliers.map((supplier) =>
          supplier.id === supplierId
            ? {
                ...supplier,
                name,
                area: input.area.trim(),
                contact: input.contact.trim(),
                supplyType: input.supplyType,
              }
            : supplier,
        ),
        audit: audit(latest, "Supplier updated", `${name} supplier details updated.`),
      };
    });
    return true;
  }, [updateStore]);

  const setSupplierStatus = useCallback((supplierId: string, status: SupplierStatus) => {
    updateStore((current) => {
      if (isReadOnly(current.role)) return current;
      const supplier = current.suppliers.find((item) => item.id === supplierId);
      if (!supplier || supplier.status === status) return current;
      return {
        ...current,
        suppliers: current.suppliers.map((item) =>
          item.id === supplierId ? { ...item, status } : item,
        ),
        audit: audit(
          current,
          status === "inactive" ? "Supplier deactivated" : "Supplier reactivated",
          supplier.name,
        ),
      };
    });
  }, [updateStore]);

  const updateProduct = useCallback((productId: string, input: NewProductInput) => {
    const current = stateRef.current;
    if (isReadOnly(current.role) || current.products.some((product) => product.id !== productId && product.sku.toLowerCase() === input.sku.trim().toLowerCase())) return false;
    updateStore((latest) => {
      if (isReadOnly(latest.role) || !latest.products.some((product) => product.id === productId) || latest.products.some((product) => product.id !== productId && product.sku.toLowerCase() === input.sku.trim().toLowerCase())) return latest;
      return {
        ...latest,
        products: latest.products.map((product) => product.id === productId ? {
          ...product,
          sku: input.sku.trim(),
          name: input.name.trim(),
          category: input.category,
          hsn: input.hsn.trim(),
          gstRate: input.gstRate / 100,
          purchasePrice: round2(input.purchasePrice),
          sellingPrice: round2(input.sellingPrice),
          minStock: input.minStock,
        } : product),
        audit: audit(latest, "Product updated", `${input.sku.trim()} · ${input.name.trim()} product master details updated.`),
      };
    });
    return true;
  }, [updateStore]);

  const setProductStatus = useCallback((productId: string, status: "active" | "inactive") => {
    updateStore((current) => {
      if (isReadOnly(current.role)) return current;
      const product = current.products.find((item) => item.id === productId);
      if (!product || product.status === status) return current;
      return {
        ...current,
        products: current.products.map((item) => item.id === productId ? { ...item, status } : item),
        audit: audit(current, status === "inactive" ? "Product archived" : "Product reactivated", `${product.sku} · ${product.name}.`),
      };
    });
  }, [updateStore]);

  const recordSale = useCallback((input: NewSaleInput): string | null => {
    const current = stateRef.current;
    if (isReadOnly(current.role)) return "This workspace is read-only.";
    const error = validateNewSale(input, current);
    if (error) return error;
    const product = current.products.find((item) => item.id === input.productId)!;
    const taxType = taxTreatmentForPlaceOfSupply(input.placeOfSupplyCode, current.workspace.stateCode);
    const order = matchingOrder(current, input.platform, input.orderId);
    const document: SaleDocument = {
      id: newRecordId("doc"),
      type: "invoice",
      documentNumber: input.documentNumber.trim(),
      documentDate: input.documentDate,
      orderDate: order?.orderDate ?? input.documentDate,
      orderId: input.orderId.trim(),
      platform: input.platform,
      customerState: input.customerState.trim(),
      buyerType: input.buyerType ?? "unknown",
      buyerGstin: input.buyerType === "b2b" ? input.buyerGstin?.trim().toUpperCase() : undefined,
      placeOfSupplyCode: input.placeOfSupplyCode.trim(),
      taxType,
      status: "issued",
      paymentStatus: isMarketplacePlatform(input.platform)
        ? (order?.paidDate && order.receivedAmount != null ? "paid" : "pending")
        : input.paymentStatus,
      settlementStatus: "not_settled",
      stockReturnStatus: "not_applicable",
      notes: "Recorded from the sale form.",
      lines: [makeSaleLine({
        id: newRecordId("line"), product: { ...product, hsn: input.hsn.trim(), gstRate: input.taxRate },
        qty: input.qty, gross: input.gross, discount: input.discount, taxType,
      })],
      charges: [],
    };
    updateStore((state) => ({
      ...state,
      saleDocuments: [document, ...state.saleDocuments],
      audit: audit(state, "Invoice recorded", `${document.documentNumber} for ${product.name} was recorded.`),
    }));
    return null;
  }, [updateStore]);

  const recordSaleOrders = useCallback((inputs: SaleOrderInput[]): string | null => {
    const current = stateRef.current;
    if (isReadOnly(current.role)) return "This workspace is read-only.";
    if (!inputs.length) return "Enter at least one order reference.";
    const orders: LifecycleOrder[] = [];
    const invoices: SaleDocument[] = [];
    for (const entry of inputs) {
      const input = !entry.orderReference.trim() && inputs.length === 1 && !isMarketplacePlatform(entry.platform)
        ? { ...entry, orderReference: `SALE-${crypto.randomUUID().toUpperCase()}` }
        : entry;
      const error = validateSaleOrder(input, {
        products: current.products, orders: [...orders, ...current.orders],
        saleDocuments: [...invoices, ...current.saleDocuments],
      });
      if (error) return error;
      const order = makeSaleOrder(input, newRecordId, new Date().toISOString());
      orders.push(order);
      if (input.invoice) {
        const product = current.products.find((item) => item.id === input.productId)!;
        const taxType = taxTreatmentForPlaceOfSupply(input.placeOfSupplyCode, current.workspace.stateCode);
        invoices.push({
          id: newRecordId("doc"), type: "invoice", documentNumber: input.invoice.number.trim(),
          documentDate: input.invoice.date, orderDate: input.orderDate, orderId: order.orderReference,
          platform: input.platform, customerState: order.customerState, placeOfSupplyCode: order.placeOfSupplyCode,
          taxType, status: "issued", paymentStatus: input.stage === "paid" ? "paid" : "pending",
          settlementStatus: "not_settled", stockReturnStatus: "not_applicable",
          lines: [makeSaleLine({
            id: newRecordId("line"), product: { ...product, hsn: input.invoice.hsn.trim(), gstRate: input.invoice.taxRate },
            qty: input.quantity, gross: input.grossUnitPrice, discount: input.discount, taxType,
          })],
          charges: [],
        });
      }
    }
    updateStore((state) => ({
      ...state,
      orders: [...orders, ...state.orders],
      saleDocuments: [...invoices, ...state.saleDocuments],
      audit: audit(state, "Sales or orders recorded", `${orders.length} order(s) recorded.`),
    }));
    return null;
  }, [updateStore]);

  const createLifecycleOrder = useCallback((input: Omit<LifecycleOrder,"id"|"status"|"events"|"platformAdjustment">, initialStatus: "ordered"|"shipped"="shipped") => {
    const current=stateRef.current;
    if(isReadOnly(current.role)||!input.orderReference.trim()||!input.productId||!input.customerState.trim()||!/^\d{1,2}$/.test(input.placeOfSupplyCode)||!isValidIsoDate(input.orderDate)||!Number.isInteger(input.quantity)||input.quantity<1||!Number.isFinite(input.grossUnitPrice)||input.grossUnitPrice<0||!Number.isFinite(input.discount)||input.discount<0||input.discount>input.grossUnitPrice*input.quantity||current.orders.some(o=>o.platform===input.platform&&o.orderReference.toLowerCase()===input.orderReference.trim().toLowerCase())) return false;
    const now=new Date().toISOString();
    const events:LifecycleOrder["events"]=[{id:newRecordId("event"),status:"ordered",eventDate:input.orderDate,createdAt:now}];
    if(initialStatus==="shipped")events.push({id:newRecordId("event"),status:"shipped",eventDate:input.shippedDate??input.orderDate,createdAt:now});
    const order:LifecycleOrder={...input,id:newRecordId("order"),orderReference:input.orderReference.trim(),status:initialStatus,shippedDate:initialStatus==="shipped"?(input.shippedDate??input.orderDate):undefined,platformAdjustment:0,events};
    updateStore(c=>({...c,orders:[order,...c.orders],audit:audit(c,"Order recorded",`${order.orderReference} · ${order.platform}`)})); return true;
  },[updateStore]);
  const createLifecycleOrders=useCallback((inputs:Omit<LifecycleOrder,"id"|"status"|"events"|"platformAdjustment">[])=>{
    const c=stateRef.current; if(isReadOnly(c.role)||!inputs.length||inputs.some(x=>x.quantity!==1))return false;
    const keys=new Set(c.orders.map(o=>`${o.platform}:${o.orderReference.toLowerCase()}`));
    for(const x of inputs){const k=`${x.platform}:${x.orderReference.trim().toLowerCase()}`;if(!x.orderReference.trim()||!x.productId||!x.customerState.trim()||!/^\d{1,2}$/.test(x.placeOfSupplyCode)||!isValidIsoDate(x.orderDate)||!Number.isInteger(x.quantity)||x.quantity<1||!Number.isFinite(x.grossUnitPrice)||x.grossUnitPrice<0||!Number.isFinite(x.discount)||x.discount<0||x.discount>x.grossUnitPrice*x.quantity||keys.has(k))return false;keys.add(k)}
    const now=new Date().toISOString();const orders=inputs.map(x=>({...x,id:newRecordId("order"),orderReference:x.orderReference.trim(),status:"shipped" as const,shippedDate:x.shippedDate??x.orderDate,platformAdjustment:0,events:[{id:newRecordId("event"),status:"ordered" as const,eventDate:x.orderDate,createdAt:now},{id:newRecordId("event"),status:"shipped" as const,eventDate:x.shippedDate??x.orderDate,createdAt:now}]}));
    updateStore(cur=>({...cur,orders:[...orders,...cur.orders],audit:audit(cur,"Bulk orders recorded",`${orders.length} orders created atomically.`)}));return true;
  },[updateStore]);
  const transitionLifecycleOrders=useCallback((ids:string[],status:LifecycleOrderStatus,date:string)=>{
    let count=0;const allowed:Record<LifecycleOrderStatus,LifecycleOrderStatus[]>={ordered:["shipped","cancelled"],shipped:["delivered","return_customer","return_rto"],delivered:["paid","return_customer","return_rto"],paid:[],cancelled:[],return_customer:["return_received"],return_rto:["return_received"],return_received:["resellable","not_resellable"],resellable:[],not_resellable:[]};
    updateStore(c=>{if(isReadOnly(c.role)||!["shipped","delivered","cancelled"].includes(status))return c;const chosen=c.orders.filter(o=>ids.includes(o.id));if(!chosen.length||chosen.length!==new Set(ids).size||chosen.some(o=>!allowed[o.status].includes(status)||!canApplySaleDate(o,date)))return c;count=chosen.length;const now=new Date().toISOString();return {...c,orders:c.orders.map(o=>ids.includes(o.id)?{...o,status,events:[...o.events,{id:newRecordId("event"),status,eventDate:date,createdAt:now}],...(status==="delivered"?{deliveredDate:date}:{}),...(status==="shipped"?{shippedDate:date}:{})}:o),audit:audit(c,"Bulk order status updated",`${count} orders → ${status}`)}});return count;
  },[updateStore]);
  const transitionLifecycleOrder=useCallback((id:string,status:LifecycleOrderStatus,date:string,amount?:number)=>{
    const allowed:Record<LifecycleOrderStatus,LifecycleOrderStatus[]>={ordered:["shipped","cancelled"],shipped:["delivered","return_customer","return_rto"],delivered:["paid","return_customer","return_rto"],paid:[],cancelled:[],return_customer:["return_received"],return_rto:["return_received"],return_received:["resellable","not_resellable"],resellable:[],not_resellable:[]};
    let ok=false; updateStore(c=>{if(isReadOnly(c.role))return c;const o=c.orders.find(x=>x.id===id);if(!o||!allowed[o.status].includes(status)||!canApplySaleDate(o,date)||((status==="paid"||status==="return_customer"||status==="return_rto")&&(!Number.isFinite(amount)||Number(amount)<0)))return c;ok=true;const event={id:newRecordId("event"),status,eventDate:date,amount,createdAt:new Date().toISOString()};let adjustments=c.inventoryAdjustments;let docs=c.saleDocuments;let expenses=c.expenses;const orderPatch:Partial<LifecycleOrder>={};
      if (status === "return_customer" || status === "return_rto") {
        const isRto = status === "return_rto";
        const fee = isRto ? (amount ?? 0) : (amount ?? Number(c.workspace.settings?.default_return_fee ?? 157));
        orderPatch.returnFee = fee;
        if (fee > 0) expenses = [{ id: newRecordId("return_fee"), date, type: "Return shipping fee",
          description: `${isRto ? "RTO" : "Customer return"} shipping · ${o.orderReference}`,
          amount: fee, paymentMode: "Cash", paymentStatus: "paid", paymentDate: date, includeInCashFlow: true }, ...expenses];
      }
      if(status==="resellable"){
        const invoice=docs.find(d=>d.type==="invoice"&&d.platform===o.platform&&d.orderId.trim().toLowerCase()===o.orderReference.trim().toLowerCase()&&d.status==="issued");
        const creditNote=invoice&&docs.find(d=>d.type==="credit_note"&&d.originalDocumentId===invoice.id&&d.status==="issued");
        if(creditNote){docs=docs.map(d=>d.id===creditNote.id?{...d,stockReturnStatus:"received",stockReturnDate:o.returnReceivedDate??date}:d);}
        else {
          const isRto=o.events.some(existingEvent=>existingEvent.status==="return_rto");
          adjustments=[{id:newRecordId("stock_adjustment"),productId:o.productId,date,quantityDelta:o.quantity,unitCost:getAverageRecordedUnitCost(c,o.productId,date),reason:isRto?"RTO return resellable":"Customer return resellable",notes:o.orderReference},...adjustments];
        }
        orderPatch.returnResellable=true;orderPatch.returnReceivedDate=o.returnReceivedDate??date;
      }
      if(status==="not_resellable"){orderPatch.returnResellable=false;orderPatch.returnReceivedDate=o.returnReceivedDate??date;orderPatch.returnWriteoffCost=round2(getAverageRecordedUnitCost(c,o.productId,date)*o.quantity);}
      if(status==="return_received")orderPatch.returnReceivedDate=date;
      return {...c,saleDocuments:docs,expenses,inventoryAdjustments:adjustments,orders:c.orders.map(x=>x.id!==id?x:{...x,...orderPatch,status,events:[...x.events,event],...(status==="shipped"?{shippedDate:date}:{}),...(status==="delivered"?{deliveredDate:date}:{}),...(status==="paid"?{paidDate:date,receivedAmount:amount}: {})}),audit:audit(c,"Order status updated",`${o.orderReference} → ${status}`)}});return ok;
  },[updateStore]);
  const savePayoutCheck = useCallback((input: Omit<PayoutCheck, "id" | "createdAt">, receivedDate: string, allocations: { id: string; amount: number }[]) => {
    let ok = false;
    updateStore(c => {
      if (isReadOnly(c.role) || !isValidIsoDate(receivedDate) || !allocations.length) return c;
      const amounts = new Map(allocations.map(a => [a.id, a.amount]));
      if (amounts.size !== allocations.length || input.orderIds.length !== amounts.size ||
          input.orderIds.some(id => !amounts.has(id)) ||
          allocations.some(a => !Number.isFinite(a.amount) || a.amount <= 0 ||
            !c.orders.some(o => o.id === a.id && o.platform === input.platform && !o.paidDate &&
              ["shipped", "delivered"].includes(o.status) && canApplySaleDate(o, receivedDate) &&
              !o.events.some(e => ["return_customer", "return_rto"].includes(e.status)))) ||
          round2(allocations.reduce((sum, a) => sum + a.amount, 0)) !== input.actualTotal) return c;
      const updated = c.orders.map(o => {
        const amount = amounts.get(o.id);
        if (amount == null) return o;
        return { ...o, status: "paid" as const, paidDate: receivedDate, receivedAmount: amount,
          events: [...o.events, { id: newRecordId("event"), status: "paid" as const, eventDate: receivedDate, amount, createdAt: new Date().toISOString() }] };
      });
      ok = true;
      return { ...c, orders: updated, payoutChecks: [{ ...input, id: newRecordId("payout_check"), createdAt: new Date().toISOString() }, ...c.payoutChecks],
        audit: audit(c, "Payout check saved", `Actual ${input.actualTotal}; difference ${input.difference}.`) };
    });
    return ok;
  }, [updateStore]);
  const undoLifecycleOrder = useCallback((id: string) => {
    let ok = false;
    updateStore((current) => {
      if (isReadOnly(current.role)) return current;
      const order = current.orders.find((item) => item.id === id);
      if (!order || !canUndoLifecycleOrder(order)) return current;
      const events = sortLifecycleEvents(order.events).slice(0, -1);
      const status = events[events.length - 1].status;
      ok = true;
      return {
        ...current,
        orders: current.orders.map((item) => item.id === id ? {
          ...item, status, events,
          shippedDate: events.findLast((event) => event.status === "shipped")?.eventDate,
          deliveredDate: events.findLast((event) => event.status === "delivered")?.eventDate,
        } : item),
        audit: audit(current, "Order status undone", order.orderReference),
      };
    });
    return ok;
  }, [updateStore]);

  const recordPurchase = useCallback((input: NewPurchaseInput) => {
    const current = stateRef.current;
    const validSupplier =
      Boolean(input.supplierId) &&
      current.suppliers.some((supplier) => supplier.id === input.supplierId && supplier.status === "active");
    const lineIsValid = (line: NewPurchaseInput["lines"][number]) => {
      const product = current.products.find((item) => item.id === line.productId);
      return Boolean(
        product &&
          product.status === "active" &&
          Number.isFinite(line.qty) &&
          line.qty > 0 &&
          Number.isFinite(line.unitCost) &&
          line.unitCost >= 0 &&
          Number.isFinite(line.gstRate) &&
          line.gstRate >= 0 &&
          line.gstRate <= 1,
      );
    };
    if (
      isReadOnly(current.role) ||
      !validSupplier ||
      !input.invoiceNo.trim() ||
      input.invoiceNo.trim().toLowerCase() === "nil" ||
      current.purchases.some((item) => item.supplierId === input.supplierId && item.invoiceNo.trim().toLowerCase() === input.invoiceNo.trim().toLowerCase()) ||
      input.lines.length === 0 ||
      !input.lines.every(lineIsValid) ||
      !isValidIsoDate(input.date)
    ) {
      return false;
    }

    const total = round2(input.lines.reduce((amount, line) => amount + (line.total ?? round2(line.qty * line.unitCost * (1 + line.gstRate))), 0));
    const initialPayment = input.initialPayment;
    if (initialPayment && (!Number.isFinite(initialPayment.amount) || round2(initialPayment.amount) <= 0 ||
        initialPayment.amount > total + 0.001 || !isValidIsoDate(initialPayment.paymentDate) ||
        (initialPayment.method !== "Cash" && !initialPayment.reference?.trim()))) return false;

    updateStore((latest) => {
      if (isReadOnly(latest.role) || latest.purchases.some((item) => item.supplierId === input.supplierId && item.invoiceNo.trim().toLowerCase() === input.invoiceNo.trim().toLowerCase())) return latest;
      const lines = input.lines.flatMap((line) => {
        const product = latest.products.find((item) => item.id === line.productId);
        if (!product || product.status !== "active") return [];
        const taxable = line.taxable ?? round2(line.qty * line.unitCost);
        const gstAmount = line.gstAmount ?? round2(taxable * line.gstRate);
        return [
          {
            id: newRecordId("purchase_line"),
            productId: product.id,
            description: product.name,
            qty: line.qty,
            unitCost: Math.round((line.unitCost + Number.EPSILON) * 1_000_000) / 1_000_000,
            taxable,
            gstRate: line.gstRate,
            gstAmount,
            gstTreatment: line.gstTreatment,
            total: line.total ?? round2(taxable + gstAmount),
          },
        ];
      });
      if (lines.length !== input.lines.length) return latest;

      const total = round2(lines.reduce((lineTotal, line) => lineTotal + line.total, 0));
      const initialPayment = input.initialPayment;
      if (
        initialPayment &&
        (!Number.isFinite(initialPayment.amount) ||
          initialPayment.amount <= 0 ||
          initialPayment.amount > total + 0.001 ||
          !isValidIsoDate(initialPayment.paymentDate) ||
          (initialPayment.method !== "Cash" && !initialPayment.reference?.trim()))
      ) {
        return latest;
      }

      const purchaseId = newRecordId("purchase");
      const supplier = latest.suppliers.find((item) => item.id === input.supplierId);
      const payment: PurchasePayment | null = initialPayment
        ? {
            id: newRecordId("purchase_payment"),
            purchaseId,
            amount: round2(initialPayment.amount),
            paymentDate: initialPayment.paymentDate,
            method: initialPayment.method,
            reference: initialPayment.reference?.trim() || undefined,
            notes: initialPayment.notes?.trim() || undefined,
            status: "posted",
            idempotencyKey: newRecordId("payment_key"),
          }
        : null;

      return {
        ...latest,
        purchases: [
          {
            id: purchaseId,
            date: input.date,
            invoiceNo: input.invoiceNo.trim() || "Nil",
            supplierId: input.supplierId,
            paymentMode: payment?.method ?? "Cash",
            legacyPaidAmount: 0,
            lines,
          },
          ...latest.purchases,
        ],
        purchasePayments: payment
          ? [payment, ...latest.purchasePayments]
          : latest.purchasePayments,
        audit: audit(
          latest,
          "Purchase recorded",
          `${lines.length} line${lines.length === 1 ? "" : "s"} totalling ₹${total} recorded${
            supplier ? ` from ${supplier.name}` : ""
          }${payment ? ` with an initial payment of ₹${payment.amount}` : ""}.`,
        ),
      };
    });
    return true;
  }, [updateStore]);

  const recordPurchasePayment = useCallback((input: NewPurchasePaymentInput) => {
    const current = stateRef.current;
    const purchase = current.purchases.find((item) => item.id === input.purchaseId);
    if (
      isReadOnly(current.role) ||
      !purchase ||
      !isValidIsoDate(input.paymentDate) ||
      (input.method !== "Cash" && !input.reference?.trim()) ||
      !input.idempotencyKey.trim() ||
      current.purchasePayments.some((payment) => payment.idempotencyKey === input.idempotencyKey) ||
      !purchasePaymentFits(current, purchase, input.amount)
    ) {
      return false;
    }

    updateStore((latest) => {
      if (isReadOnly(latest.role)) return latest;
      const target = latest.purchases.find((item) => item.id === input.purchaseId);
      if (!target || !purchasePaymentFits(latest, target, input.amount)) return latest;
      const supplier = latest.suppliers.find((item) => item.id === target.supplierId);
      const payment: PurchasePayment = {
        id: newRecordId("purchase_payment"),
        purchaseId: target.id,
        amount: round2(input.amount),
        paymentDate: input.paymentDate,
        method: input.method,
        reference: input.reference?.trim() || undefined,
        notes: input.notes?.trim() || undefined,
        status: "posted",
        idempotencyKey: input.idempotencyKey.trim(),
      };
      return {
        ...latest,
        purchasePayments: [payment, ...latest.purchasePayments],
        audit: audit(
          latest,
          "Purchase payment recorded",
          `₹${payment.amount} paid${supplier ? ` to ${supplier.name}` : ""} against invoice ${target.invoiceNo}.`,
        ),
      };
    });
    return true;
  }, [updateStore]);

  const updatePurchaseReference = useCallback((purchaseId: string, invoiceNo: string) => {
    const current = stateRef.current;
    const purchase = current.purchases.find((item) => item.id === purchaseId);
    const reference = invoiceNo.trim();
    if (
      isReadOnly(current.role) || !purchase || !reference || reference.toLowerCase() === "nil" ||
      !isProvisionalPurchaseReference(purchase.invoiceNo) ||
      current.purchases.some((item) => item.id !== purchaseId && item.supplierId === purchase.supplierId && item.invoiceNo.trim().toLowerCase() === reference.toLowerCase())
    ) return false;
    updateStore((latest) => {
      const target = latest.purchases.find((item) => item.id === purchaseId);
      if (!target || !isProvisionalPurchaseReference(target.invoiceNo) || latest.purchases.some((item) => item.id !== purchaseId && item.supplierId === target.supplierId && item.invoiceNo.trim().toLowerCase() === reference.toLowerCase())) return latest;
      return {
        ...latest,
        purchases: latest.purchases.map((item) => item.id === purchaseId ? { ...item, invoiceNo: reference } : item),
        audit: audit(latest, "Supplier bill reference corrected", `${target.invoiceNo} → ${reference}.`),
      };
    });
    return true;
  }, [updateStore]);

  const recordInventoryAdjustment = useCallback((input: NewInventoryAdjustmentInput) => {
    const current = stateRef.current;
    const product = current.products.find((item) => item.id === input.productId);
    if (
      isReadOnly(current.role) || current.inventoryAdjustmentsAvailable === false || !product || product.status !== "active" ||
      !isValidIsoDate(input.date) || !Number.isFinite(input.quantityDelta) || input.quantityDelta === 0 ||
      !Number.isFinite(input.unitCost) || input.unitCost < 0 || input.reason.trim().length < 3 ||
      (latestPurchaseOrAdjustmentDate(current, input.productId) !== null && input.date < latestPurchaseOrAdjustmentDate(current, input.productId)!) ||
      getStockForProduct(current, input.productId) + input.quantityDelta < -0.0001
    ) return false;

    updateStore((latest) => {
      const latestProduct = latest.products.find((item) => item.id === input.productId);
      if (
        isReadOnly(latest.role) || latest.inventoryAdjustmentsAvailable === false || !latestProduct || latestProduct.status !== "active" ||
        (latestPurchaseOrAdjustmentDate(latest, input.productId) !== null && input.date < latestPurchaseOrAdjustmentDate(latest, input.productId)!) ||
        getStockForProduct(latest, input.productId) + input.quantityDelta < -0.0001
      ) return latest;
      const adjustment = {
        id: newRecordId("stock_adjustment"),
        productId: input.productId,
        date: input.date,
        quantityDelta: input.quantityDelta,
        unitCost: round2(input.unitCost),
        reason: input.reason.trim(),
        notes: input.notes?.trim() || undefined,
      };
      return {
        ...latest,
        inventoryAdjustments: [adjustment, ...latest.inventoryAdjustments],
        audit: audit(latest, "Stock adjusted", `${latestProduct.sku}: ${adjustment.quantityDelta > 0 ? "+" : ""}${adjustment.quantityDelta} · ${adjustment.reason}.`),
      };
    });
    return true;
  }, [updateStore]);

  const updatePurchasePayment = useCallback(
    (paymentId: string, input: UpdatePurchasePaymentInput) => {
      const current = stateRef.current;
      const original = current.purchasePayments.find((payment) => payment.id === paymentId);
      const purchase = original
        ? current.purchases.find((item) => item.id === original.purchaseId)
        : undefined;
      if (
        isReadOnly(current.role) ||
        !original ||
        original.status !== "posted" ||
        !purchase ||
        !isValidIsoDate(input.paymentDate) ||
        (input.method !== "Cash" && !input.reference?.trim()) ||
        !Number.isFinite(input.amount) ||
        input.amount <= 0 ||
        input.amount > purchaseOutstanding(current, purchase) + original.amount + 0.001
      ) {
        return false;
      }

      updateStore((latest) => {
        if (isReadOnly(latest.role)) return latest;
        const target = latest.purchasePayments.find((payment) => payment.id === paymentId);
        const targetPurchase = target
          ? latest.purchases.find((item) => item.id === target.purchaseId)
          : undefined;
        if (!target || target.status !== "posted" || !targetPurchase) return latest;
        if (
          !Number.isFinite(input.amount) ||
          input.amount <= 0 ||
          input.amount > purchaseOutstanding(latest, targetPurchase) + target.amount + 0.001
        ) {
          return latest;
        }

        const correctedAt = new Date().toISOString();
        const replacement: PurchasePayment = {
          id: newRecordId("purchase_payment"),
          purchaseId: target.purchaseId,
          amount: round2(input.amount),
          paymentDate: input.paymentDate,
          method: input.method,
          reference: input.reference?.trim() || undefined,
          notes: input.notes?.trim() || undefined,
          status: "posted",
          idempotencyKey: newRecordId("payment_key"),
        };
        const reversedOriginal: PurchasePayment = {
          ...target,
          status: "reversed",
          reversedAt: correctedAt,
          reversalReason: "Corrected entry",
        };

        return {
          ...latest,
          purchasePayments: [
            reversedOriginal,
            replacement,
            ...latest.purchasePayments.filter((payment) => payment.id !== paymentId),
          ],
          audit: audit(
            latest,
            "Purchase payment corrected",
            `₹${target.amount} payment against invoice ${targetPurchase.invoiceNo} was reversed and replaced with ₹${replacement.amount}.`,
          ),
        };
      });
      return true;
    },
    [updateStore],
  );

  const reversePurchasePayment = useCallback(
    (paymentId: string, reason: string) => {
      const current = stateRef.current;
      const payment = current.purchasePayments.find((item) => item.id === paymentId);
      if (isReadOnly(current.role) || !payment || payment.status !== "posted") {
        return false;
      }

      updateStore((latest) => {
        if (isReadOnly(latest.role)) return latest;
        const target = latest.purchasePayments.find((item) => item.id === paymentId);
        if (!target || target.status !== "posted") return latest;
        const purchase = latest.purchases.find((item) => item.id === target.purchaseId);
        const reversedAt = new Date().toISOString();
        return {
          ...latest,
          purchasePayments: latest.purchasePayments.map((item) =>
            item.id === paymentId
              ? {
                  ...item,
                  status: "reversed" as const,
                  reversedAt,
                  reversalReason: reason.trim() || "Reversed",
                }
              : item,
          ),
          audit: audit(
            latest,
            "Purchase payment reversed",
            `₹${target.amount} payment against invoice ${purchase?.invoiceNo ?? "unknown"} was reversed.`,
          ),
        };
      });
      return true;
    },
    [updateStore],
  );

  const recordExpense = useCallback((input: NewExpenseInput) => {
    if (isReadOnly(stateRef.current.role) || validateExpense(input)) return false;
    const expense = makeExpense(input, newRecordId("expense"));
    updateStore((current) => ({
      ...current, expenses: [expense, ...current.expenses],
      audit: audit(current, "Expense recorded", `${expense.type} for ₹${expense.amount} was added.`),
    }));
    return true;
  }, [updateStore]);

  const recordCashAddition = useCallback((input: NewCashAdditionInput) => {
    const current = stateRef.current;
    if (isReadOnly(current.role) || !isValidIsoDate(input.date) || input.date > todayLocalDate() ||
      !Number.isFinite(input.amount) || input.amount <= 0 || !input.source.trim()) return false;
    const addition = { ...input, id: newRecordId("cash"), amount: round2(input.amount), note: input.note?.trim() || undefined };
    updateStore((latest) => ({
      ...latest,
      workspace: {
        ...latest.workspace,
        settings: {
          ...latest.workspace.settings,
          cash_additions: [addition, ...(latest.workspace.settings?.cash_additions ?? [])],
        },
      },
      audit: audit(latest, "Cash added", `${addition.source} · ₹${addition.amount.toFixed(2)} on ${addition.date}.`),
    }));
    return true;
  }, [updateStore]);

  const updateExpense = useCallback((id: string, input: NewExpenseInput) => {
    const current = stateRef.current;
    const existing = current.expenses.find((item) => item.id === id);
    if (isReadOnly(current.role) || !existing || (!existing.paymentStatus && !existing.includeInCashFlow) || validateExpense(input)) return false;
    const updated = makeExpense(input, id);
    updateStore((state) => ({
      ...state, expenses: state.expenses.map((item) => item.id === id ? updated : item),
      audit: audit(state, "Expense updated", `${updated.type} · ₹${updated.amount}.`),
    }));
    return true;
  }, [updateStore]);

  const markExpensePaid = useCallback((id: string, date: string, method: PurchasePaymentMethod) => {
    const current = stateRef.current;
    const expense = current.expenses.find((item) => item.id === id);
    const paid = expense && applyExpensePayment(expense, date, method);
    if (isReadOnly(current.role) || !paid) return false;
    updateStore((state) => ({
      ...state, expenses: state.expenses.map((item) => item.id === id ? paid : item),
      audit: audit(state, "Expense paid", `${paid.type} · ₹${paid.amount} paid on ${date}.`),
    }));
    return true;
  }, [updateStore]);

  const updateMapping = useCallback((rowId: string, productId: string) => {
    updateStore((current) => {
      if (isReadOnly(current.role)) return current;
      return {
        ...current,
        importRows: current.importRows.map((row) =>
          row.id === rowId
            ? {
                ...row,
                mappedProductId: productId,
                status: "ready",
              }
            : row,
        ),
        audit: audit(
          current,
          "Import mapping confirmed",
          `Row ${rowId} mapped to ${productId}. The raw platform value is preserved.`,
        ),
      };
    });
  }, [updateStore]);

  const ignoreImportRow = useCallback((rowId: string) => {
    updateStore((current) => {
      if (isReadOnly(current.role)) return current;
      return {
        ...current,
        importRows: current.importRows.map((row) =>
          row.id === rowId ? { ...row, status: "ignored" } : row,
        ),
        audit: audit(current, "Import row ignored", `Row ${rowId} was ignored.`),
      };
    });
  }, [updateStore]);

  const stageImportRows = useCallback((rows: ImportRow[]) => {
    if (rows.length === 0) return 0;

    const batchId = isDemoMode() ? rows[0].batchId : crypto.randomUUID();
    const stagedRows = isDemoMode()
      ? rows
      : rows.map((row) => ({
          ...row,
          id: crypto.randomUUID(),
          batchId,
          suggestedProductId: stateRef.current.products.some((product) => product.id === row.suggestedProductId)
            ? row.suggestedProductId
            : "",
          mappedProductId: stateRef.current.products.some((product) => product.id === row.mappedProductId)
            ? row.mappedProductId
            : undefined,
        }));

    let addedCount = 0;
    updateStore((current) => {
      if (isReadOnly(current.role)) return current;
      const existingOrderKeys = new Set(current.importRows.map(importRowKey));
      const uniqueRows = stagedRows.filter((row) => {
        const key = importRowKey(row);
        if (existingOrderKeys.has(key)) return false;
        existingOrderKeys.add(key);
        return true;
      });

      addedCount = uniqueRows.length;
      if (uniqueRows.length === 0) return current;
      return {
        ...current,
        importRows: [...uniqueRows, ...current.importRows],
        audit: audit(
          current,
          "Import file staged",
          `${uniqueRows.length} new rows were added for review; duplicates were skipped.`,
        ),
      };
    });
    return addedCount;
  }, [updateStore]);

  const postReadyImports = useCallback(() => {
    const readyRows = state.importRows.filter(
      (row) =>
        row.status === "ready" &&
        row.mappedProductId &&
        state.products.some((product) => product.id === row.mappedProductId) &&
        row.documentDate &&
        isValidIsoDate(row.documentDate) &&
        !currentDocumentOrderExists(state.saleDocuments, row),
    );
    if (readyRows.length === 0) return 0;

    updateStore((current) => {
      if (isReadOnly(current.role)) return current;
      const existing = new Set(current.saleDocuments.map((document) => document.id));
      const existingOrderKeys = new Set(current.saleDocuments
        .filter((document) => document.type === "invoice" && document.status === "issued")
        .map(issuedInvoiceOrderKey));
      const documents: SaleDocument[] = [];
      const postedRowIds: string[] = [];

      for (const row of current.importRows) {
        if (row.status !== "ready" || !row.mappedProductId) continue;
        if (!row.documentDate || !isValidIsoDate(row.documentDate)) continue;
        if (currentDocumentOrderExists(current.saleDocuments, row)) continue;
        const documentId = isDemoMode() ? `doc_imp_${row.id}` : newRecordId("document");
        if (existing.has(documentId)) continue;
        const product = current.products.find((item) => item.id === row.mappedProductId);
        if (!product) continue;
        const orderKey = `${row.platform}:${normalizedImportKeyPart(row.platformOrderId)}`;
        if (existingOrderKeys.has(orderKey)) continue;

        const customerState = row.customerState?.trim() || current.workspace.state;
        const placeOfSupplyCode = row.placeOfSupplyCode?.trim() || current.workspace.stateCode;
        const taxType = taxTreatmentForPlaceOfSupply(placeOfSupplyCode, current.workspace.stateCode);

        documents.push({
          id: documentId,
          type: "invoice",
          documentNumber: isDemoMode()
            ? `imp-${row.platformOrderId.slice(-6)}`
            : `IMP-${Date.now()}-${documents.length + 1}`,
          documentDate: row.documentDate,
          orderDate: row.orderDate ?? row.documentDate,
          orderId: row.platformOrderId,
          platform: row.platform,
          customerState,
          placeOfSupplyCode,
          taxType,
          status: "issued",
          paymentStatus: "pending",
          settlementStatus: "not_settled",
          stockReturnStatus: "not_applicable",
          notes: `Imported from staging row ${row.id}.`,
          lines: [
            makeSaleLine({
              id: newRecordId("line"),
              product,
              description: row.description,
              hsn: row.hsn,
              qty: row.qty,
              gross: row.qty > 0 ? row.gross / row.qty : row.gross,
              lineGross: row.gross,
              discount: row.discount,
              taxType,
            }),
          ],
          charges: [],
        });
        postedRowIds.push(row.id);
        existing.add(documentId);
        existingOrderKeys.add(orderKey);
      }

      if (documents.length === 0) return current;

      return {
        ...current,
        saleDocuments: [...documents, ...current.saleDocuments],
        importRows: current.importRows.map((row) =>
          postedRowIds.includes(row.id) ? { ...row, status: "imported" } : row,
        ),
        audit: audit(
          current,
          "Imports posted",
          `${documents.length} staged rows were converted into invoices; duplicates and undated rows were skipped.`,
        ),
      };
    });
    return readyRows.length;
  }, [state.importRows, state.products, state.saleDocuments, updateStore]);

  const setCapital = useCallback((amount: number, note?: string) => {
    updateStore((current) => {
      if (isReadOnly(current.role)) return current;
      const next = round2(amount);
      return {
        ...current,
        workspace: { ...current.workspace, capital: next },
        audit: audit(
          current,
          "Capital reconciled",
          note?.trim()
            ? `Capital set to ${next}. ${note.trim()}`
            : `Capital set to ${next}.`,
        ),
      };
    });
  }, [updateStore]);

  const updateWorkspaceConfiguration = useCallback((filingFrequency: "monthly" | "quarterly", periodStart: string) => {
    const current = stateRef.current;
    if (current.role !== "owner" || !isValidIsoDate(periodStart)) return false;
    updateStore((latest) => {
      if (latest.role !== "owner") return latest;
      if (latest.workspace.settings?.filing_frequency === filingFrequency && latest.workspace.periodStart === periodStart) return latest;
      return {
        ...latest,
        workspace: { ...latest.workspace, periodStart, settings: { ...latest.workspace.settings, filing_frequency: filingFrequency } },
        audit: audit(latest, "GST configuration updated", `Filing frequency set to ${filingFrequency}; registration effective date set to ${periodStart}.`),
      };
    });
    return true;
  }, [updateStore]);


  const saveCaPeriodWorkflow = useCallback((periodKey: string, workflow: CaPeriodWorkflow) => {
    const current = stateRef.current;
    if (current.role !== "owner" || !/^\d{4}-\d{2}-\d{2}__\d{4}-\d{2}-\d{2}$/.test(periodKey)) return false;
    const statuses = {
      source_records: ["needs_records", "ready_for_review", "ca_reviewed"],
      gstr1: ["needs_records", "draft_ready", "ca_reviewed", "filed"],
      gstr2b: ["needs_records", "reconciled", "ca_reviewed"],
      gstr3b: ["needs_records", "draft_ready", "ca_reviewed", "filed"],
    } as const;
    for (const key of Object.keys(statuses) as CaWorkflowTaskKey[]) {
      const task = workflow[key];
      if (!statuses[key].includes(task.status as never) || task.reference.length > 160 || task.evidenceUrl.length > 500) return false;
      if (task.evidenceUrl && !/^https?:\/\//i.test(task.evidenceUrl)) return false;
      if (task.completedDate && !isValidIsoDate(task.completedDate)) return false;
      if ((key === "gstr1" || key === "gstr3b") && task.status === "filed" && (!task.reference.trim() || !task.completedDate)) return false;
    }
    updateStore((latest) => {
      if (latest.role !== "owner") return latest;
      return {
        ...latest,
        workspace: {
          ...latest.workspace,
          settings: {
            ...latest.workspace.settings,
            ca_period_workflows: {
              ...latest.workspace.settings?.ca_period_workflows,
              [periodKey]: workflow,
            },
          },
        },
        audit: audit(latest, "CA period workflow updated", `${periodKey.replace("__", " to ")} status and evidence references saved.`),
      };
    });
    return true;
  }, [updateStore]);

  const updateDeliveryDefaults = useCallback((delivery: number, payment: number, returnFee: number) => {
    if (stateRef.current.role !== "owner" || !Number.isInteger(delivery) || !Number.isInteger(payment) ||
      delivery < 0 || payment < 0 || delivery > 365 || payment > 365 || !Number.isFinite(returnFee) || returnFee < 0) return false;
    updateStore(latest => ({ ...latest, workspace: { ...latest.workspace, settings: { ...latest.workspace.settings,
      assumed_delivery_days: delivery, payment_days_after_delivery: payment, default_return_fee: returnFee } },
      audit: audit(latest, "Delivery defaults updated", "Delivery, payout and return fee defaults saved.") }));
    return true;
  }, [updateStore]);

  const updatePricingDefaults = useCallback((defaults: PricingDefaults) => {
    const current = stateRef.current;
    if (current.role !== "owner") return false;
    updateStore((latest) => {
      if (latest.role !== "owner") return latest;
      return {
        ...latest,
        workspace: {
          ...latest.workspace,
          settings: {
            ...latest.workspace.settings,
            pricing_defaults: defaults,
            pricing_defaults_prompt_pending: false,
          },
        },
        audit: audit(latest, "Pricing defaults updated", `Default platform set to ${defaults.platform}; pricing calculator defaults saved.`),
      };
    });
    return true;
  }, [updateStore]);

  const dismissPricingDefaultsPrompt = useCallback(() => {
    updateStore((latest) => {
      if (latest.role !== "owner" || !latest.workspace.settings?.pricing_defaults_prompt_pending) return latest;
      return {
        ...latest,
        workspace: {
          ...latest.workspace,
          settings: { ...latest.workspace.settings, pricing_defaults_prompt_pending: false },
        },
      };
    });
  }, [updateStore]);

  const setSettlementStatus = useCallback(
    (documentId: string, status: SettlementStatus) => {
      updateStore((current) => {
        if (isReadOnly(current.role)) return current;
        return {
          ...current,
          saleDocuments: current.saleDocuments.map((doc) =>
            doc.id === documentId ? { ...doc, settlementStatus: status } : doc,
          ),
          audit: audit(
            current,
            "Settlement updated",
            `Document ${documentId} marked ${status.replace(/_/g, " ")}.`,
          ),
        };
      });
    },
    [updateStore],
  );

  const recordCreditNote = useCallback((input: NewCreditNoteInput): string | null => {
    const current = stateRef.current;
    if (isReadOnly(current.role)) return "This workspace is read-only.";
    const original = current.saleDocuments.find((document) => document.id === input.originalDocumentId);
    const error = validateCreditNote(input.documentNumber, input.documentDate, original, current.saleDocuments);
    if (error || !original) return error ?? "Select an issued invoice.";
    const order = matchingOrder(current, original.platform, original.orderId);
    const creditNote: SaleDocument = {
      id: newRecordId("credit_note"),
      type: "credit_note",
      documentNumber: input.documentNumber.trim(),
      documentDate: input.documentDate,
      orderDate: original.orderDate,
      orderId: original.orderId,
      platform: original.platform,
      customerState: original.customerState,
      buyerType: original.buyerType ?? "unknown",
      buyerGstin: original.buyerGstin,
      placeOfSupplyCode: original.placeOfSupplyCode,
      taxType: original.taxType,
      status: "issued",
      paymentStatus: "pending",
      settlementStatus: "not_settled",
      stockReturnStatus: initialCreditStockStatus(order),
      originalDocumentId: original.id,
      originalDocumentNumber: original.documentNumber,
      notes: input.reason?.trim() || `Credit note against ${original.documentNumber}.`,
      lines: original.lines.map((line) => ({ ...line, id: newRecordId("credit_line") })),
      charges: original.charges.map((charge) => ({ ...charge, id: newRecordId("credit_charge") })),
    };
    updateStore((state) => ({
      ...state,
      saleDocuments: [creditNote, ...state.saleDocuments],
      orders: order ? state.orders.map((item) => item.id === order.id
        ? { ...item, creditNoteId: creditNote.id } : item) : state.orders,
      audit: audit(state, "Credit note recorded", `${creditNote.documentNumber} corrects ${original.documentNumber}.`),
    }));
    return null;
  }, [updateStore]);

  const recordCreditRefund = useCallback((documentId: string, refundDate: string) => {
    updateStore((current) => {
      if (isReadOnly(current.role) || !isValidIsoDate(refundDate)) return current;
      const document = current.saleDocuments.find((item) => item.id === documentId && item.type === "credit_note" && item.status === "issued");
      if (!document) return current;
      return {
        ...current,
        saleDocuments: current.saleDocuments.map((item) => item.id === documentId ? { ...item, paymentStatus: "refunded", refundDate } : item),
        audit: audit(current, "Credit refund recorded", `${document.documentNumber} · ${refundDate}.`),
      };
    });
  }, [updateStore]);

  const recordOrderRefund = useCallback((orderId: string, refundDate: string, amount: number) => {
    let saved = false;
    updateStore((current) => {
      const order = current.orders.find((item) => item.id === orderId);
      if (isReadOnly(current.role) || !order || !canRecordUnbilledOrderRefund(order, current.saleDocuments) ||
        !isValidIsoDate(refundDate) || !Number.isFinite(amount) || amount <= 0 || amount > round2(order.grossUnitPrice * order.quantity - order.discount)) return current;
      saved = true;
      return {
        ...current,
        orders: current.orders.map((item) => item.id === orderId ? { ...item, refundDate, refundAmount: round2(amount) } : item),
        audit: audit(current, "Order refund recorded", `${order.orderReference} · ${refundDate}.`),
      };
    });
    return saved;
  }, [updateStore]);

  const setStockReturnStatus = useCallback(
    (documentId: string, status: StockReturnStatus, receivedDate?: string) => {
        updateStore((current) => {
        if (isReadOnly(current.role)) return current;
        if (status === "received" && (!receivedDate || !isValidIsoDate(receivedDate))) return current;
        const document = current.saleDocuments.find((item) => item.id === documentId && item.type === "credit_note");
        if (!document || document.stockReturnStatus === "not_applicable" ||
            matchingOrder(current, document.platform, document.orderId)) return current;
        return {
          ...current,
          saleDocuments: current.saleDocuments.map((doc) =>
            doc.id === documentId && doc.type === "credit_note" ? { ...doc, stockReturnStatus: status, stockReturnDate: status === "received" ? receivedDate : undefined } : doc,
          ),
          audit: audit(
            current,
            "Stock return updated",
            `Document ${documentId} return marked ${status.replace(/_/g, " ")}.`,
          ),
        };
      });
    },
    [updateStore],
  );

  const resetDemo = useCallback(() => {
    if (!isDemoMode()) return;
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // The save effect will surface the storage failure after the reset.
    }
    setPersistenceError("");
    const seed = cloneSeed();
    stateRef.current = seed;
    setState(seed);
  }, []);

  const recordAudit = useCallback((action: string, detail: string) => {
    if (!isDemoMode()) return;
    updateStore((current) => ({ ...current, audit: audit(current, action, detail) }));
  }, [updateStore]);

  const getArchive = useCallback(() => JSON.stringify(state, null, 2), [state]);

  const restoreState = useCallback(
    (json: string) => {
      if (!isDemoMode()) return false;
      try {
        const parsed = JSON.parse(json) as unknown;
        if (!isValidState(parsed)) return false;
        parsed.inventoryAdjustments ??= [];
        parsed.orders ??= [];
        parsed.payoutChecks ??= [];
        if (isReadOnly(state.role)) return false;
        const next = {
          ...parsed,
          role: state.role,
          audit: audit(parsed, "Books restored", "State restored from an archive file."),
        };
        stateRef.current = next;
        setState(next);
        return true;
      } catch {
        return false;
      }
    },
    [state.role],
  );

  const value = useMemo(
    () => ({
      state,
      hydrated,
      connectionStatus,
      connectionError,
      persistenceError,
      signOut,
      setRole,
      createProduct,
      createSupplier,
      updateSupplier,
      setSupplierStatus,
      updateProduct,
      setProductStatus,
      recordSale,
      recordSaleOrders,
      createLifecycleOrder,
      transitionLifecycleOrder,
      transitionLifecycleOrders, createLifecycleOrders,
      undoLifecycleOrder,
      savePayoutCheck,
      recordPurchase,
      updatePurchaseReference,
      recordPurchasePayment,
      recordInventoryAdjustment,
      updatePurchasePayment,
      reversePurchasePayment,
      recordExpense,
      recordCashAddition,
      updateExpense,
      markExpensePaid,
      updateMapping,
      ignoreImportRow,
      postReadyImports,
      resetDemo,
      stageImportRows,
      setCapital,
      updateWorkspaceConfiguration,
      saveCaPeriodWorkflow,
      updatePricingDefaults,
      updateDeliveryDefaults,
      dismissPricingDefaultsPrompt,
      setSettlementStatus,
      recordCreditNote,
      recordCreditRefund,
      recordOrderRefund,
      setStockReturnStatus,
      recordAudit,
      restoreState,
      getArchive,
    }),
    [
      state,
      hydrated,
      connectionStatus,
      connectionError,
      persistenceError,
      signOut,
      setRole,
      createProduct,
      createSupplier,
      updateSupplier,
      setSupplierStatus,
      updateProduct,
      setProductStatus,
      recordSale,
      recordSaleOrders,
      createLifecycleOrder,
      transitionLifecycleOrder,
      transitionLifecycleOrders, createLifecycleOrders,
      undoLifecycleOrder,
      savePayoutCheck,
      recordPurchase,
      updatePurchaseReference,
      recordPurchasePayment,
      recordInventoryAdjustment,
      updatePurchasePayment,
      reversePurchasePayment,
      recordExpense,
      recordCashAddition,
      updateExpense,
      markExpensePaid,
      updateMapping,
      ignoreImportRow,
      postReadyImports,
      resetDemo,
      stageImportRows,
      setCapital,
      updateWorkspaceConfiguration,
      saveCaPeriodWorkflow,
      updatePricingDefaults,
      updateDeliveryDefaults,
      dismissPricingDefaultsPrompt,
      setSettlementStatus,
      recordCreditNote,
      recordCreditRefund,
      recordOrderRefund,
      setStockReturnStatus,
      recordAudit,
      restoreState,
      getArchive,
    ],
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo() {
  const context = useContext(DemoContext);
  if (!context) throw new Error("useDemo must be used inside DemoProvider");
  return context;
}
