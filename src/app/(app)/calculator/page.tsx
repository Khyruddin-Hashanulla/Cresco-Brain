"use client";

import { useState } from "react";
import Link from "next/link";
import {
  IndianRupee,
  Info,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useDemo } from "@/components/demo-provider";
import {
  AccessDenied,
  Badge,
  Card,
  CardHeader,
  PageHeader,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/ui";
import { formatINR, formatPercent, getStockForProduct, round2 } from "@/lib/accounting";
import { can, ROLE_LABELS } from "@/lib/permissions";
import { SELLING_PLATFORMS } from "@/lib/types";
import type { SellingPlatform } from "@/lib/types";

export default function CalculatorPage() {
  const { state } = useDemo();
  const defaults = state.workspace.settings?.pricing_defaults;
  const [productId, setProductId] = useState(state.products[0]?.id || "");
  const [purchasePrice, setPurchasePrice] = useState(String(state.products[0]?.purchasePrice || 0));
  const [purchaseGstTreatment, setPurchaseGstTreatment] = useState<"none" | "added" | "included">("none");
  const [purchaseGstRate, setPurchaseGstRate] = useState(String((state.products[0]?.gstRate ?? 0) * 100));
  const [platform, setPlatform] = useState<SellingPlatform>(defaults?.platform ?? state.workspace.sellingPlatform ?? "Meesho");
  const [packaging, setPackaging] = useState("");
  const [transport, setTransport] = useState("");
  const [delivery, setDelivery] = useState("");
  const [commission, setCommission] = useState("");
  const [returnLoss, setReturnLoss] = useState("");
  const [gstRate, setGstRate] = useState("");
  const [targetProfit, setTargetProfit] = useState("");
  const [targetProfitMode, setTargetProfitMode] = useState<"percent" | "amount">("percent");

  const [platformWorkspaceId, setPlatformWorkspaceId] = useState(state.workspace.id);
  if (platformWorkspaceId !== state.workspace.id) {
    setPlatformWorkspaceId(state.workspace.id);
    setPlatform(defaults?.platform ?? state.workspace.sellingPlatform ?? "Meesho");
    const firstProduct = state.products[0];
    setProductId(firstProduct?.id ?? "");
    setPurchasePrice(String(firstProduct?.purchasePrice ?? 0));
    setPurchaseGstRate(String((firstProduct?.gstRate ?? 0) * 100));
  }

  if (!can(state.role, "view:calculator")) {
    return <AccessDenied role={ROLE_LABELS[state.role]} />;
  }

  const product = state.products.find((item) => item.id === productId);
  const stock = product ? getStockForProduct(state, product.id) : 0;
  const selectedCommissionDefault = defaults?.commissions?.[platform] ?? (platform === "Amazon" || platform === "Flipkart" ? 5 : 0);
  const effective = (input: string, fallback: number | null | undefined) => input.trim() === "" ? (fallback ?? 0) : Number(input);
  const packagingValue = effective(packaging, defaults?.packagingCost);
  const transportValue = effective(transport, defaults?.transportCost);
  const deliveryValue = effective(delivery, defaults?.deliveryHomeToHub);
  const commissionValue = effective(commission, selectedCommissionDefault);
  const returnLossValue = effective(returnLoss, defaults?.returnLossPercent);
  const gstValue = effective(gstRate, defaults?.gstPercent ?? (product ? product.gstRate * 100 : 0));
  const purchaseRate = purchaseGstTreatment === "none" ? 0 : effective(purchaseGstRate, product ? product.gstRate * 100 : 0) / 100;
  const enteredPurchasePrice = Number(purchasePrice || 0);
  const purchaseTaxable = round2(purchaseGstTreatment === "included"
    ? enteredPurchasePrice / (1 + purchaseRate)
    : enteredPurchasePrice);
  const inputGst = round2(purchaseGstTreatment === "added"
    ? purchaseTaxable * purchaseRate
    : purchaseGstTreatment === "included" ? enteredPurchasePrice - purchaseTaxable : 0);
  const supplierBillTotal = round2(purchaseGstTreatment === "added" ? purchaseTaxable + inputGst : enteredPurchasePrice);
  const targetValue = effective(targetProfit, targetProfitMode === "percent" ? defaults?.targetProfitPercent : 0);
  const cost = purchaseTaxable + packagingValue + transportValue + deliveryValue;
  const expectedReturnRate = returnLossValue / 100;
  const returnChargeValue = defaults?.returnChargePerProduct ?? 0;
  const expectedReturnCost = returnChargeValue * expectedReturnRate;
  const totalCost = cost + expectedReturnCost;
  const commissionRate = commissionValue / 100;
  const gst = gstValue / 100;
  const targetProfitAmount = targetProfitMode === "amount" ? targetValue : totalCost * (targetValue / 100);
  const priceDenominator = Math.max(0.01, 1 / (1 + gst) - commissionRate);

  const breakEvenGross = totalCost / priceDenominator;
  const suggestedGross = (totalCost + targetProfitAmount) / priceDenominator;

  const suggestedNet = suggestedGross / (1 + gst);
  const suggestedCommission = suggestedGross * commissionRate;
  const profit = suggestedNet - suggestedCommission - totalCost;
  const margin = suggestedNet > 0 ? profit / suggestedNet : 0;
  const targetMargin = suggestedNet > 0 ? targetProfitAmount / suggestedNet : 0;
  const potential = profit * stock;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Pricing simulator"
        title="Product pricing calculator"
        description="Enter your unit costs and expected return rate. Set a profit target to calculate your GST-inclusive MRP."
        actions={<Badge tone="primary">CA-Reviewed Direction</Badge>}
      />

      {defaults?.returnChargePerProduct == null ? (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between" role="status">
          <p>No return fee is saved in Default configuration, so the calculator currently uses ₹0 for expected return cost.</p>
          <Link href="/settings#default-configuration" className="shrink-0 font-bold underline underline-offset-2">Set return fee in Settings</Link>
        </div>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader
            title="Inputs"
            description="Choose how the supplier charged GST on your purchase. Sales GST is separate and is used to calculate the customer MRP."
          />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-on-surface-variant">Platform &amp; product</h3>
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="calc-platform">Selling platform</label>
              <select id="calc-platform" className={inputClass} value={platform} onChange={(event) => { setPlatform(event.target.value as SellingPlatform); setCommission(""); }}>
                {SELLING_PLATFORMS.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="calc-product">
                Product
              </label>
              <select
                id="calc-product"
                className={inputClass}
                value={productId}
                onChange={(event) => {
                  const next = state.products.find((item) => item.id === event.target.value);
                  setProductId(event.target.value);
                  if (next) {
                    setPurchasePrice(String(next.purchasePrice));
                    setGstRate(String(next.gstRate * 100));
                    setPurchaseGstRate(String(next.gstRate * 100));
                  }
                }}
              >
                {state.products.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.sku} · {item.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <h3 className="border-t border-outline-variant pt-4 text-xs font-bold uppercase tracking-wide text-on-surface-variant">Costs &amp; fees</h3>
            </div>
            <NumberField
              id="calc-purchase"
              label={purchaseGstTreatment === "included" ? "Purchase price (incl. GST, ₹)" : purchaseGstTreatment === "added" ? "Purchase price (before GST, ₹)" : "Purchase price (₹)"}
              value={purchasePrice}
              onChange={setPurchasePrice}
            />
            <div>
              <label className={labelClass} htmlFor="calc-purchase-gst-treatment">Supplier GST treatment</label>
              <select id="calc-purchase-gst-treatment" className={inputClass} value={purchaseGstTreatment} onChange={(event) => setPurchaseGstTreatment(event.target.value as "none" | "added" | "included")}>
                <option value="none">No GST charged</option>
                <option value="added">GST added to price</option>
                <option value="included">GST included in price</option>
              </select>
            </div>
            <NumberField
              id="calc-purchase-gst"
              label="Supplier GST rate (%)"
              value={purchaseGstTreatment === "none" ? "0" : purchaseGstRate}
              onChange={setPurchaseGstRate}
              placeholder={product ? `Product default: ${formatPercent(product.gstRate)}` : "Enter invoice GST rate"}
              disabled={purchaseGstTreatment === "none"}
            />
            <NumberField
              id="calc-packaging"
              label="Packaging (₹)"
              value={packaging}
              onChange={setPackaging}
              placeholder={defaults?.packagingCost == null ? "Enter packaging cost" : `Default: ₹${defaults.packagingCost}`}
            />
            <NumberField
              id="calc-transport"
              label="Transport (₹)"
              value={transport}
              onChange={setTransport}
              placeholder={defaults?.transportCost == null ? "Enter transport cost" : `Default: ₹${defaults.transportCost}`}
            />
            <NumberField
              id="calc-delivery"
              label="Delivery boy: home to hub (₹)"
              value={delivery}
              onChange={setDelivery}
              placeholder={defaults?.deliveryHomeToHub == null ? "Enter delivery cost" : `Default: ₹${defaults.deliveryHomeToHub}`}
            />
            <NumberField
              id="calc-commission"
              label={`${platform} commission (%)`}
              value={commission}
              onChange={setCommission}
              placeholder={`Default: ${selectedCommissionDefault}%`}
            />
            <NumberField
              id="calc-return"
              label="Expected return rate (%)"
              value={returnLoss}
              onChange={setReturnLoss}
              placeholder={defaults?.returnLossPercent == null ? "Enter expected return rate" : `Default: ${defaults.returnLossPercent}%`}
            />
            <NumberField
              id="calc-gst"
              label="Sales GST (%)"
              value={gstRate}
              onChange={setGstRate}
              placeholder={`Default: ${gstValue}%`}
            />
            <div className="sm:col-span-2">
              <h3 className="border-t border-outline-variant pt-4 text-xs font-bold uppercase tracking-wide text-on-surface-variant">Profit target</h3>
            </div>
            <div>
              <label className={labelClass} htmlFor="calc-target-mode">Profit target type</label>
              <select id="calc-target-mode" className={inputClass} value={targetProfitMode} onChange={(event) => { setTargetProfitMode(event.target.value as "percent" | "amount"); setTargetProfit(""); }}>
                <option value="percent">Percentage on cost</option>
                <option value="amount">Fixed amount (₹)</option>
              </select>
            </div>
            <NumberField
              id="calc-target"
              label={targetProfitMode === "amount" ? "Target profit (₹)" : "Target profit on cost (%)"}
              value={targetProfit}
              onChange={setTargetProfit}
              placeholder={targetProfitMode === "amount" ? "For example, 120" : defaults?.targetProfitPercent == null ? "Enter target profit %" : `Default: ${defaults.targetProfitPercent}%`}
            />
          </div>
          <div className="border-t border-outline-variant bg-surface-container-low px-5 py-3 text-[11px] leading-4 text-on-surface-variant">
            Profit estimate uses pre-tax product cost {formatINR(purchaseTaxable)} plus operating costs. Supplier bill {formatINR(supplierBillTotal)} includes {formatINR(inputGst)} Input GST; Input GST is shown separately and is not assumed claimable. Stock on hand: {stock}.
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="border-[#cfe3ff] bg-[#f5faff]">
            <div className="p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-[16px] font-semibold text-[#003352]">
                  Suggested MRP (incl. GST)
                </h2>
                <Sparkles className="size-4 text-primary" aria-hidden />
              </div>
              <p className="mt-2 font-display text-[36px] font-bold leading-11 tracking-[-0.5px] tabular-nums text-[#003352]">
                {formatINR(suggestedGross)}
              </p>
              <p className="mt-1 text-[12px] text-[#24526f]">MRP including {formatPercent(gst)} GST</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link
                  href={`/products?add=1&sell=${suggestedGross.toFixed(2)}`}
                  className={primaryButtonClass}
                >
                  Create Product At This Price
                </Link>
                {product ? (
                  <Link
                    href={`/products?edit=${product.id}&sell=${suggestedGross.toFixed(2)}`}
                    className={secondaryButtonClass}
                  >
                    Update {product.sku} Price
                  </Link>
                ) : null}
              </div>
              <p className="mt-2 text-[11px] leading-4 text-[#24526f]">
                Opens the product form with this GST-inclusive selling price filled in. You still
                confirm the save.
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Metric label="Break-even" value={formatINR(breakEvenGross)} />
                <Metric label="Net revenue" value={formatINR(suggestedNet)} />
                <Metric label="Commission" value={formatINR(suggestedCommission)} />
                <Metric
                  label="Profit / unit"
                  value={formatINR(profit)}
                  tone={profit >= 0 ? "success" : "error"}
                />
              </div>
            </div>
          </Card>

          <Card>
            <div className="p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-[16px] font-semibold text-on-surface">
                  Unit economics
                </h2>
                <Badge tone={margin >= targetMargin ? "success" : "warning"}>
                  {formatPercent(margin)} Margin
                </Badge>
              </div>
              <div className="mt-3 space-y-2 text-[12px]">
                <Line label="Customer price" value={formatINR(suggestedGross)} />
                <Line label={`Less GST @ ${formatPercent(gst)}`} value={`- ${formatINR(suggestedGross - suggestedNet)}`} muted />
                <Line label="Less commission" value={`- ${formatINR(suggestedCommission)}`} muted />
                <Line label="Less product + packaging + transport + delivery" value={`- ${formatINR(cost)}`} muted />
                <Line label="Less expected return cost" value={`- ${formatINR(expectedReturnCost)}`} muted />
                <div className="border-t border-outline-variant pt-2">
                  <Line label="Profit / unit" value={formatINR(profit)} strong />
                </div>
              </div>
              <div className="mt-3 rounded-lg bg-surface-container-low p-3 text-[12px]">
                <p className="font-bold text-on-surface">Supplier purchase (per unit)</p>
                <Line label="Taxable purchase cost" value={formatINR(purchaseTaxable)} />
                <Line label="Input GST recorded" value={formatINR(inputGst)} muted />
                <Line label="Supplier bill total" value={formatINR(supplierBillTotal)} strong />
                <p className="mt-2 text-[10px] leading-4 text-on-surface-variant">Input GST eligibility is not assessed by this pricing estimate. Verify it against the supplier invoice with your CA.</p>
              </div>
              {inputGst > 0 ? <p className="mt-2 text-[10px] leading-4 text-on-surface-variant">Profit and suggested MRP use the pre-tax purchase cost. If this Input GST is not recoverable, actual profit may be lower by up to {formatINR(inputGst)} per unit.</p> : null}
              <div className="mt-4 rounded-lg bg-surface-container-low p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-on-surface-variant">
                    Potential profit on {stock} units
                  </span>
                  <span className="font-display text-[18px] font-bold tabular-nums text-on-surface">
                    {formatINR(potential)}
                  </span>
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <Card className="border-warning-container bg-warning-container/40">
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start">
          <Info className="mt-0.5 size-4 shrink-0 text-on-warning-container" aria-hidden />
          <div>
            <h2 className="font-display text-[16px] font-semibold text-on-warning-container">
              How this estimate works
            </h2>
            <p className="mt-1 text-[12px] leading-5 text-on-warning-container">
              The calculator spreads the expected return charge across all orders
              using return fee × expected return rate. It adds your profit target to
              total unit cost, then adds GST to show the customer MRP. Actual
              marketplace settlements can include other fees that are not estimated here.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {state.workspace.isDemo ? <Badge tone="primary">
                <ShieldCheck className="size-3" aria-hidden />
                Demo only
              </Badge> : null}
              <Badge tone="neutral">
                <IndianRupee className="size-3" aria-hidden />
                Commission, shipping and TCS need the settlement report
              </Badge>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

function NumberField({
  id,
  label,
  value,
  onChange,
  placeholder,
  disabled = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <div>
      <label className={labelClass} htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="number"
        min="0"
        step="0.01"
        className={inputClass}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "success" | "error";
}) {
  return (
    <div className="rounded-lg border border-[#cfe3ff] bg-white/70 px-3 py-2">
      <p className="text-[10px] font-bold uppercase tracking-[0.3px] text-[#24526f]">
        {label}
      </p>
      <p
        className={`mt-0.5 text-[13px] font-bold tabular-nums ${tone === "error" ? "text-error" : tone === "success" ? "text-success" : "text-[#003352]"
          }`}
      >
        {value}
      </p>
    </div>
  );
}

function Line({
  label,
  value,
  muted,
  strong,
}: {
  label: string;
  value: string;
  muted?: boolean;
  strong?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-0.5">
      <span className={muted ? "text-on-surface-variant" : "text-on-surface"}>{label}</span>
      <span className={strong ? "font-bold tabular-nums text-on-surface" : "tabular-nums text-on-surface"}>
        {value}
      </span>
    </div>
  );
}
