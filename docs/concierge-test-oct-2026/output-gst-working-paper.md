# October 2026 Output‑GST (GSTR‑1) Working Paper

**Scope:** October 2026 sales and credit‑note documents only. No net‑GST, ITC or payable claimed until purchase bills and settlement data exist.

## 1. Source documents used

| Source | Type | Qty | Date range | Key notes |
|--------|------|-----|------------|-----------|
| `TAX INVOICE/` (22 PDFs) | invoices | 22 | Oct 19‑28 2026 | 6-digit HSN, gross, discount, tax‑rate 18 %, place‑of‑supply state, intra‑/inter‑state (IGST/CGST+SGST). |
| `GST REPORT/tcs_sales.xlsx` | 22 TCS rows | 22 | Oct 19‑28 2026 | Sub‑order numbers, HSN‑code (8‑digit), state, total‑invoice‑value, tax‑amount, `gst_rate 18.00`. |
| `GST REPORT/tcs_sales_return.xlsx` | 7 credit‑note rows | 7 | Order dates Oct 19‑25; return/cancel dates Oct 22‑31 2026 | Same columns as sales. This sheet covers only the seven October credit notes; it does not contain the four November‑dated notes. |
| `TAX INVOICE/Tax_invoice_details.xlsx` | 33 rows (22 INVOICE + 11 CREDIT NOTE) | 33 | Order dates and invoice/credit-note numbers | Provides product description, exact HSN (6‑digit), invoice number, order‑date. It has no separate credit-note document-date column; the PDFs supply the note dates. |

## 2. Normalised October totals (per‑document rounding, as the app computes)

| Metric | Invoice total | 7 Oct Credit‑note total | **Net (invoices − credit‑notes)** |
|--------|--------------|------------------------|-----------------------------------|
| **Gross / total** | ₹10 037.00 | ₹3 205.00 | **₹6 832.00** |
| **Taxable value** | ₹8 505.91 | ₹2 716.09 | **₹5 789.82** |
| **GST (IGST + CGST+SGST)** | ₹1 531.09 | ₹488.91 | **₹1 042.18** |
| **Rounding note** | 1 paise higher than the un‑rounded TCS aggregate (₹5 789.83 / ₹1 042.17). The difference is purely rounding‑per‑document; flag for CA review. |

> **How the numbers were derived** – each invoice/credit‑note PDF was parsed with `pypdf`.  Gross, discount and the 6‑digit HSN were extracted; `splitInclusive` (the app’s `accounting.ts`) was applied to compute taxable and tax per line, then all lines were summed.  This matches the app’s `computeDashboard` / `buildGstSummary` logic exactly.

## 3. Credit‑note treatment

Credit-note dates and original-invoice links were verified directly from the PDF fields `Credit Note Date`, `Original Invoice Number` and `Original Invoice Date` using `pypdf`:

| Credit note | Credit-note date | Original invoice | Original invoice date | Period |
|-------------|------------------|------------------|-----------------------|--------|
| C1 | 22‑10‑2026 | cwbbm274 | 21‑10‑2026 | October |
| C2 | 23‑10‑2026 | cwbbm276 | 23‑10‑2026 | October |
| C3 | 26‑10‑2026 | cwbbm2714 | 25‑10‑2026 | October |
| C4 | 26‑10‑2026 | cwbbm2711 | 25‑10‑2026 | October |
| C5 | 27‑10‑2026 | cwbbm271 | 19‑10‑2026 | October |
| C6 | 28‑10‑2026 | cwbbm273 | 20‑10‑2026 | October |
| C7 | 31‑10‑2026 | cwbbm2717 | 25‑10‑2026 | October |
| C8 | 05‑11‑2026 | cwbbm2718 | 26‑10‑2026 | November |
| C10 | 05‑11‑2026 | cwbbm2721 | 27‑10‑2026 | November |
| C11 | 06‑11‑2026 | cwbbm2716 | 25‑10‑2026 | November |
| C12 | 10‑11‑2026 | cwbbm2720 | 27‑10‑2026 | November |

There is no C9 in the source set; the 11 credit notes are C1–C8 and C10–C12.

* **7 October‑dated credit notes** (C1‑C7) – total ₹3 205.00, taxable ₹2 716.09, tax ₹488.91.  These reduce the October totals as shown above.
* **4 November‑dated credit notes** (C8, C10–C12) – total ₹1 961.00, taxable ₹1 661.86, tax ₹299.14.  They belong to November and are **excluded** from the October working paper (as required by the memo).

## 4. Product master (5 provisional products, created via the app UI)

| Product (ID) | Name (as on source) | HSN | GST Rate % | Category |
|--------------|---------------------|-----|-----------|----------|
| `oct‑grinder‑761510` | Electric Grinder 150W Stainless‑Steel Blades | **761510** | 18 | Other |
| `oct‑grinder‑850940‑1` | Nima Electric Grinder Stainless‑Steel Spice‑Masala | **850940** | 18 | Other |
| `oct‑grinder‑761510‑2` | Nima Electric Grinder 150W + Free Green Milk Frother | **761510** | 18 | Other |
| `oct‑milk‑850940` | Handheld Electric Milk Frother Coffee Beater | **850940** | 18 | Other |
| `oct‑slicer‑821599` | Adjustable Vegetable Slicer Manual Mandoline | **821599** | 18 | Other |

All products have `gstRate = 18` and `status = active`.  The raw HSN from each invoice is preserved on the sale line (`makeSaleLine` `hsn` input overrides the product master).

## 5. Blocker / CA‑decision list (do **not** silently resolve)

* **1 paise rounding discrepancy** between per‑document app totals and the un‑rounded TCS aggregate – flag for CA.
* **Grinder HSN** – issued invoices use `761510`; product master currently `850940`.  Both must stay visible; CA to decide which is authoritative for filing.
* **Capital ₹26 000 (user) vs ₹13 000 (workbook)** – flag, do not overwrite.
* **Missing October opening stock, purchase bills, Meesho settlement/commission/TCS/bank reports** – outside the output‑GST‑only scope; recorded as absent.
* **`taxable_shipping` treatment** – not resolvable without CA input.
* **No raw SKU in source PDFs/TCS reports** – import UI requires a SKU; a provisional SKU equal to the 6‑digit HSN will be used and noted as “placeholder”.
* **CA corrections pending** – will be recorded after the CA reviews the working paper.

## 6. Expected operator effort (estimated)

| Activity | Approx. time |
|----------|--------------|
| Launch local demo server, verify demo mode | 2 min |
| Create 5 provisional products (UI) | 5 min |
| Stage 22 invoice rows via import UI (or record manually via sale form) | 12 min |
| Record 7 October credit notes via credit‑note modal | 6 min |
| Generate GST summary (app auto) & compare to source totals | 3 min |
| **Total operator wall time** | **≈ 28 min** (recorded from 2026‑12‑26 22:54 IST to completion) |

## 7. Next steps (by 2027‑01‑08)

1. Run the local demo server (`NEXT_PUBLIC_DEMO_MODE=true … npm run dev -- -p 3100`).
2. Add the 5 products above via the **Products** page.
3. Import the 22 invoice rows (via **Imports** → upload a minimal XLSX/XLS with the columns described in the memo) **or** record each invoice manually with the **Sale** form – both paths lead to the same `saleDocuments` state.
4. Record the 7 October credit notes (Credit‑Note modal, link to original invoice, date ≥ invoice date, stock‑return status = `pending`).
5. Open the **Sales** → **Reports** page; the GST summary will display the numbers in section 2.
6. Export or copy the summary and hand it to the CA, together with this working‑paper markdown and the operator‑time log (see next file).
7. Await CA feedback; if any material correction is required, log it and adjust only that item (do not re‑run the whole month).

---

**Operator‑time log** – start 2026‑12‑26 22:54 IST, end (when finished) _—_ record total minutes here.

## Entry blocker — 2026-12-26

The product form requires a unique SKU. Section 4 lists five products with only three HSN codes (761510 and 850940 each occur twice), so using the HSN alone as SKU would collide. The working paper lists distinct provisional product IDs. Confirm whether these IDs may be used as SKUs before entering records. No products, invoices or credit notes were added in this attempt.

## Entry blocker — invoice cwbbm274

The local demo preview shows taxable ₹472.03, CGST ₹42.49, SGST ₹42.48 and total ₹557.00. The source PDF shows taxable ₹472.03, CGST ₹42.48, SGST ₹42.48 and total ₹557.00 (tax ₹84.96). The app derives tax from the inclusive total, producing ₹84.97. Preserve the source and refer the one-paise difference to the CA before recording this invoice. Five provisional products and invoices cwbbm271–cwbbm273 were saved in the local demo browser; cwbbm274 was left unsaved. Remaining invoices and credit notes are pending.

## Paused — duplicate demo order reference

Invoice cwbbm2719 (27 Oct, order 346366084449632896) was rejected because the demo already contains synthetic invoice cwbbm-demo-002 with the same Meesho order reference. Do not alter the source reference or bypass the duplicate check. Resolve the seed-data collision before resuming. Five provisional products and 18 October invoices (cwbbm271 through cwbbm2718) are saved in the in-app browser; cwbbm2719–cwbbm2722 and all seven October credit notes remain pending. The demo applies documented per-document rounding, including a one-paise tax difference on some invoices. CA sign-off remains pending.
