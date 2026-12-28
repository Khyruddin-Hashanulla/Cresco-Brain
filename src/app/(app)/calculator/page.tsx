"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Check,
  Lightbulb,
  RotateCcw,
  TrendingUp,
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
  const [adsCost, setAdsCost] = useState("");
  const [commission, setCommission] = useState("");
  const [returnLoss, setReturnLoss] = useState("");
  const [gstRate, setGstRate] = useState("");
  const [sellingPrice, setSellingPrice] = useState("");
  const [fixedFee, setFixedFee] = useState("");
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
    setSellingPrice("");
    setFixedFee("");
    setAdsCost("");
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
  const adsCostValue = effective(adsCost, defaults?.adsCost);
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
  const fixedFeeValue = effective(fixedFee, 0);
  const cost = purchaseTaxable + packagingValue + transportValue + deliveryValue + adsCostValue;
  const expectedReturnRate = returnLossValue / 100;
  const returnChargeValue = defaults?.returnChargePerProduct ?? 0;
  const expectedReturnCost = returnChargeValue * expectedReturnRate;
  const totalCost = cost + expectedReturnCost + fixedFeeValue;
  const commissionRate = commissionValue / 100;
  const gst = gstValue / 100;
  const targetProfitAmount = targetProfitMode === "amount" ? targetValue : totalCost * (targetValue / 100);
  const rawDenominator = 1 / (1 + gst) - commissionRate;
  const priceDenominator = rawDenominator > 0 ? rawDenominator : 0.01;

  const breakEvenGross = totalCost / priceDenominator;
  const suggestedGross = (totalCost + targetProfitAmount) / priceDenominator;

  const selectedGross = sellingPrice.trim() === "" ? suggestedGross : Number(sellingPrice);
  const netRevenue = selectedGross / (1 + gst);
  const commissionAmount = selectedGross * commissionRate;
  const profit = netRevenue - commissionAmount - totalCost;
  const margin = netRevenue > 0 ? profit / netRevenue : 0;
  const grossMargin = selectedGross > 0 ? profit / selectedGross : 0;
  const gstAmount = selectedGross - netRevenue;
  const validPrice = Number.isFinite(selectedGross) && selectedGross >= 0 && rawDenominator > 0;
  const potential = profit * stock;

  function resetInputs() {
    setPurchasePrice(String(product?.purchasePrice ?? 0));
    setPurchaseGstTreatment("none");
    setPurchaseGstRate(String((product?.gstRate ?? 0) * 100));
    setPlatform(defaults?.platform ?? state.workspace.sellingPlatform ?? "Meesho");
    setPackaging(""); setTransport(""); setDelivery(""); setAdsCost(""); setCommission("");
    setReturnLoss(""); setGstRate(""); setTargetProfit(""); setTargetProfitMode("percent");
    setSellingPrice(""); setFixedFee("");
  }

  const breakdown = [
    { label: "Taxable purchase cost", value: purchaseTaxable, color: "#143449" },
    { label: "Packaging, transport & delivery", value: packagingValue + transportValue + deliveryValue, color: "#47677e" },
    { label: "Ads cost", value: adsCostValue, color: "#7252a3" },
    { label: "Marketplace commission", value: commissionAmount, color: "#68859b" },
    { label: "Fixed / closing fee", value: fixedFeeValue, color: "#879bad" },
    { label: "Expected return cost", value: expectedReturnCost, color: "#bb650f" },
    { label: `GST included (${formatPercent(gst)})`, value: gstAmount, color: "#a64c0b" },
    { label: "Estimated profit", value: profit, color: "#198049" },
  ];

  return <div className="calculator-workspace space-y-5">
    <PageHeader title="Decide your selling price"
      description="Enter unit costs, marketplace fees and GST to estimate profit and your break-even price."
      actions={<div className="flex flex-wrap gap-2">
        <button type="button" className={secondaryButtonClass} onClick={resetInputs}><RotateCcw className="size-4" aria-hidden /> Reset defaults</button>
        {validPrice && product ? <Link href={`/products?edit=${product.id}&sell=${selectedGross.toFixed(2)}`} className={primaryButtonClass}><Check className="size-4" aria-hidden /> Apply to product</Link>
          : <button type="button" disabled className={primaryButtonClass}><Check className="size-4" aria-hidden /> Apply to product</button>}
      </div>} />

    {defaults?.returnChargePerProduct == null ? <div className="calculator-warning" role="status">
      <p>No return fee is saved in Default configuration. Expected return cost currently uses ₹0.</p>
      <Link href="/settings#default-configuration">Set return fee in Settings</Link>
    </div> : null}
    {!validPrice ? <p role="alert" className="calculator-warning">Check the selling price and commission rate. These inputs do not produce a valid price estimate.</p> : null}

    <section className="calculator-mrp-sticky" aria-label="Suggested MRP">
      <div>
        <h2>Suggested MRP</h2>
        <p className="calculator-suggested" aria-live="polite"><TrendingUp className="size-5" aria-hidden /> {validPrice ? formatINR(suggestedGross) : "Unavailable"}</p>
        <p className="text-xs text-on-surface-variant">GST-inclusive price based on the target profit.</p>
      </div>
      {validPrice ? <button type="button" className={secondaryButtonClass} onClick={() => setSellingPrice(suggestedGross.toFixed(2))}>Use suggested price</button> : null}
    </section>
    <section className="calculator-metrics" aria-label="Pricing results">
      <Metric label="Expected profit" value={validPrice ? formatINR(profit) : "Unavailable"} tone={profit >= 0 ? "success" : "error"} detail="Per unit" />
      <Metric label="Profit margin" value={validPrice ? formatPercent(margin) : "—"} detail="Of revenue excluding GST" />
      <Metric label="Break-even price" value={validPrice ? formatINR(breakEvenGross) : "—"} detail="GST-inclusive" />
    </section>
    <div className="calculator-layout">
      <Card>
        <CardHeader title="1. Product & cost inputs" description="Results update as you change the inputs." />
        <div className="calculator-inputs">
          <h3 className="calculator-subheading">Product and selling price</h3>
          <div>
            <label className={labelClass} htmlFor="calc-product">Product selection</label>
            <select id="calc-product" className={inputClass} value={productId} onChange={event => {
              const next = state.products.find(item => item.id === event.target.value);
              setProductId(event.target.value);
              if (next) { setPurchasePrice(String(next.purchasePrice)); setGstRate(String(next.gstRate * 100)); setPurchaseGstRate(String(next.gstRate * 100)); }
              setSellingPrice("");
            }}>
              {!state.products.length ? <option value="">No products yet</option> : null}
              {state.products.map(item => <option key={item.id} value={item.id}>{item.name} · {item.sku}</option>)}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="calc-platform">Selling channel</label>
            <select id="calc-platform" className={inputClass} value={platform} onChange={event => { setPlatform(event.target.value as SellingPlatform); setCommission(""); }}>
              {SELLING_PLATFORMS.map(item => <option key={item}>{item}</option>)}
            </select>
          </div>
          <NumberField id="calc-selling" label="Selling price incl. GST (₹)" value={sellingPrice} onChange={setSellingPrice} placeholder={`Suggested: ${formatINR(suggestedGross)}`} hint="Leave blank to use the suggested price." />
          <NumberField id="calc-purchase" label={purchaseGstTreatment === "included" ? "Purchase price incl. GST (₹)" : "Purchase price (₹)"} value={purchasePrice} onChange={setPurchasePrice} hint="Supplier price per unit." />

          <div className="calculator-group">
            <h3>Supplier GST</h3>
            <div className="calculator-inputs">
              <div><label className={labelClass} htmlFor="calc-purchase-gst-treatment">Purchase treatment</label>
                <select id="calc-purchase-gst-treatment" className={inputClass} value={purchaseGstTreatment} onChange={event => setPurchaseGstTreatment(event.target.value as "none" | "added" | "included")}>
                  <option value="none">No GST charged</option><option value="added">GST added to price</option><option value="included">GST included in price</option>
                </select>
              </div>
              <NumberField id="calc-purchase-gst" label="Supplier GST (%)" value={purchaseGstTreatment === "none" ? "0" : purchaseGstRate} onChange={setPurchaseGstRate} disabled={purchaseGstTreatment === "none"} />
            </div>
          </div>

          <h3 className="calculator-subheading">Sales tax and operating costs</h3>
          <NumberField id="calc-gst" label="Sales GST (%)" value={gstRate} onChange={setGstRate} placeholder={`Default: ${gstValue}%`} />
          <NumberField id="calc-packaging" label="Packaging (₹)" value={packaging} onChange={setPackaging} placeholder={`Default: ₹${packagingValue}`} />
          <NumberField id="calc-transport" label="Transport (₹)" value={transport} onChange={setTransport} placeholder={`Default: ₹${transportValue}`} />
          <NumberField id="calc-delivery" label="Home to hub delivery (₹)" value={delivery} onChange={setDelivery} placeholder={`Default: ₹${deliveryValue}`} />
          <NumberField id="calc-ads-cost" label="Ads cost per unit (₹)" value={adsCost} onChange={setAdsCost} placeholder={`Default: ₹${adsCostValue}`} hint="Average advertising cost allocated to one product unit." />

          <div className="calculator-group">
            <h3>Marketplace deductions</h3>
            <div className="calculator-inputs">
              <NumberField id="calc-commission" label="Commission (%)" value={commission} onChange={setCommission} placeholder={`${platform} default: ${selectedCommissionDefault}%`} />
              <NumberField id="calc-fixed" label="Fixed / closing fee (₹)" value={fixedFee} onChange={setFixedFee} placeholder="Default: ₹0" />
            </div>
          </div>
          <h3 className="calculator-subheading">Returns and profit target</h3>
          <NumberField id="calc-return" label="Expected return rate (%)" value={returnLoss} onChange={setReturnLoss} placeholder={`Default: ${returnLossValue}%`} hint={`Return charge: ${formatINR(returnChargeValue)} per return.`} />
          <div><label className={labelClass} htmlFor="calc-target-mode">Profit target type</label>
            <select id="calc-target-mode" className={inputClass} value={targetProfitMode} onChange={event => { setTargetProfitMode(event.target.value as "percent" | "amount"); setTargetProfit(""); }}>
              <option value="percent">Percentage on cost</option><option value="amount">Fixed amount (₹)</option>
            </select>
          </div>
          <NumberField id="calc-target" label={targetProfitMode === "amount" ? "Target profit (₹)" : "Target profit on cost (%)"} value={targetProfit} onChange={setTargetProfit} placeholder={`Default: ${targetValue}`} />
        </div>
        <div className="calculator-tip"><Lightbulb className="size-5 shrink-0" aria-hidden /><p>Use your expected fees and return rate to compare prices. The suggested price uses your profit target on cost.</p></div>
      </Card>

      <div className="space-y-4">
        <Card className="calculator-mrp-card">
          <CardHeader title="Product pricing actions" />
          <div className="space-y-3 p-4">
            {validPrice ? <Link href={`/products?add=1&sell=${selectedGross.toFixed(2)}`} className={secondaryButtonClass}>Create product at selected price</Link> : null}
            <p className="text-xs text-on-surface-variant">Product changes are saved only after confirming the product form.</p>
            <Line label={`Potential profit on ${stock} units`} value={validPrice ? formatINR(potential) : "—"} strong />
          </div>
        </Card>
        <Card>
          <CardHeader title="2. Simple profit breakdown" description="Where the selected selling price goes." />
          <div className="calculator-breakdown">
            {validPrice && profit >= 0 && selectedGross > 0 ? <div className="calculator-bar" aria-label="Selling price allocation">
              {breakdown.map(item => <span key={item.label} title={item.label} style={{ background: item.color, width: `${Math.max(0, item.value) / selectedGross * 100}%` }} />)}
            </div> : <p className="text-xs text-on-surface-variant">Allocation bar is available for non-negative profit scenarios.</p>}
            <Line label="Selling price (customer pays)" value={formatINR(selectedGross)} strong />
            {breakdown.slice(0, -1).map(item => <Line key={item.label} label={item.label} value={`− ${formatINR(item.value)}`} color={item.color} />)}
            <Line label="Estimated net profit" value={validPrice ? formatINR(profit) : "Unavailable"} strong />
            <p className="text-xs text-on-surface-variant">Profit as a share of customer price {formatPercent(grossMargin)}. Net revenue {formatINR(netRevenue)}.</p>
          </div>
        </Card>
        <Card>
          <CardHeader title="Supplier purchase" description="Per-unit purchase breakdown." />
          <div className="space-y-2 p-4">
            <Line label="Taxable purchase cost" value={formatINR(purchaseTaxable)} />
            <Line label="Input GST recorded" value={formatINR(inputGst)} />
            <Line label="Supplier bill total" value={formatINR(supplierBillTotal)} strong />
            <p className="text-xs text-on-surface-variant">The estimate uses pre-tax purchase cost. If input GST is not recoverable, actual profit may be lower by up to {formatINR(inputGst)} per unit. Confirm eligibility with your CA.</p>
          </div>
        </Card>
        <Card>
          <CardHeader title="How break-even & GST are calculated" />
          <div className="space-y-2 p-4 text-sm text-on-surface-variant">
            <p>GST is extracted from the customer price using the sales GST rate. Break-even covers purchase cost, operating costs, fees and expected returns.</p>
            <p>Expected return cost equals the saved return charge × expected return rate. Actual marketplace settlements can include additional charges, including TCS.</p>
            <p>Commission, shipping and deductions should be checked against your settlement report.</p>
            {state.workspace.isDemo ? <Badge tone="primary">Demo only</Badge> : null}
          </div>
        </Card>
      </div>
    </div>
  </div>;
}

function NumberField({
  id,
  label,
  value,
  onChange,
  placeholder,
  disabled = false,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  hint?: string;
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
      {hint ? <p className="calculator-hint">{hint}</p> : null}
    </div>
  );
}

function Metric({ label, value, tone, detail }: { label: string; value: string; tone?: "success" | "error"; detail: string }) {
  return <Card className="calculator-metric"><p>{label}</p><strong className={tone === "success" ? "text-success" : tone === "error" ? "text-error" : ""}>{value}</strong><span>{detail}</span></Card>;
}

function Line({ label, value, strong, color }: { label: string; value: string; strong?: boolean; color?: string }) {
  return <div className={`calculator-line ${strong ? "strong" : ""}`}>
    <span>{color ? <i style={{ background: color }} /> : null}{label}</span><b>{value}</b>
  </div>;
}
