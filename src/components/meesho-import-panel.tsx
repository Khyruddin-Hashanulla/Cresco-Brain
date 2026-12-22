"use client";

import { useEffect, useRef, useState } from "react";
import { Badge, Card, CardHeader, primaryButtonClass, secondaryButtonClass } from "@/components/ui";
import { formatINR } from "@/lib/accounting";

type Preview = { project:string; fileHash: string; kind: "orders"|"payments"; fileName: string; rows: { rowNumber:number;orderReference:string;rowHash:string;data:Record<string,unknown>;issues:string[];flags?:string[];skipped:boolean;conflict:boolean;unmatched:boolean }[];added:number;skipped:number;duplicates:number;unmatched:number;errors:{rowNumber:number;message:string}[];alreadyImported:boolean };

export function MeeshoImportPanel() {
  const input = useRef<HTMLInputElement>(null);
  const [file,setFile]=useState<File|null>(null); const [kind,setKind]=useState<"orders"|"payments">("orders");
  const [preview,setPreview]=useState<Preview|null>(null); const [history,setHistory]=useState<Record<string,unknown>[]>([]);
  const [completed,setCompleted]=useState(false);
  const [busy,setBusy]=useState(false); const [message,setMessage]=useState(""); const [failure,setFailure]=useState("");
  const refresh=async()=>{const r=await fetch("/api/imports/meesho");const j=await r.json();if(r.ok)setHistory(j.batches??[]);};
  useEffect(()=>{let active=true;fetch("/api/imports/meesho").then(r=>r.json()).then(j=>{if(active&&Array.isArray(j.batches))setHistory(j.batches);}).catch(()=>undefined);return()=>{active=false;};},[]);
  async function submit(intent:"preview"|"commit") { if(!file)return;if(intent==="commit"&&preview&&!window.confirm(`This import will write to Supabase project ${preview.project}. Continue?`))return;setBusy(true);setFailure("");setMessage("");try{const body=new FormData();body.set("file",file);body.set("kind",kind);body.set("intent",intent);const response=await fetch("/api/imports/meesho",{method:"POST",body});const data=await response.json();if(!response.ok)throw new Error(data.error??"Import failed");if(intent==="preview"){setPreview(data as Preview);setMessage(`Server preview ready for project ${data.project}. Nothing has been saved.`);}else{setMessage(`Import complete: ${data.added} added, ${data.skipped} skipped, ${data.flagged} flagged.`);setPreview(null);setFile(null);setCompleted(true);await refresh();}}catch(e){setFailure(e instanceof Error?e.message:"Import failed");}finally{setBusy(false);}}
  const step = completed ? 4 : preview ? 2 : file ? 1 : 0;
  return <div className="imports-panel space-y-4">
    <div className="imports-steps" aria-label="Meesho import progress">
      {["Report type", "Upload file", "Review preview", "Confirm import", "Results"].map((label, index) => <div key={label} className={`imports-step ${index === step ? "current" : index < step ? "done" : ""}`} aria-current={index === step ? "step" : undefined}><span>{index < step ? "✓" : index + 1}</span>{label}</div>)}
    </div>
    <Card><CardHeader title="Meesho report import" description="Choose an orders export or payment workbook, preview the rows, and confirm the import. Customer contact and address fields are discarded before preview or storage." />
      <div className="flex flex-wrap items-end gap-3 p-5">
        <div><label className="mb-1 block text-xs font-bold" htmlFor="meesho-kind">Report type</label><select id="meesho-kind" className="rounded-lg border border-outline-variant bg-white p-2" value={kind} onChange={e=>{setKind(e.target.value as "orders"|"payments");setPreview(null);setCompleted(false);}}><option value="orders">Orders export (CSV/XLSX)</option><option value="payments">Payment workbook (XLSX)</option></select></div>
        <input ref={input} type="file" accept={kind==="orders"?".csv,.xlsx,.xls":".xlsx,.xls"} onChange={e=>{setFile(e.target.files?.[0]??null);setPreview(null);setCompleted(false);}} aria-label="Choose Meesho report" />
        <button type="button" className={secondaryButtonClass} disabled={!file||busy} onClick={()=>void submit("preview")}>{busy?"Processing…":"Preview report"}</button>
        {preview&&preview.errors.length===0?<button type="button" className={primaryButtonClass} disabled={busy} onClick={()=>void submit("commit")}>{preview.alreadyImported?"Confirm re-import (0 rows)":"Confirm import"}</button>:null}
      </div>
      {message?<p role="status" className="px-5 pb-3 text-sm text-success">{message}</p>:null}{failure?<p role="alert" className="px-5 pb-3 text-sm text-error">{failure}</p>:null}
    </Card>
    {preview?<Card><CardHeader title={`Preview · ${preview.fileName}`} description={`Target project: ${preview.project} · ${preview.added} candidate rows · ${preview.skipped} already imported · ${preview.duplicates} repeated source rows · ${preview.unmatched} payment references not found in order imports`} />
      {preview.alreadyImported?<p className="px-5 py-2 text-sm">This exact file was imported already; confirming will add zero rows.</p>:null}
      {preview.errors.length?<ul className="list-disc px-10 py-3 text-sm text-error">{preview.errors.map((x,i)=><li key={i}>Row {x.rowNumber}: {x.message}</li>)}</ul>:null}
      <div className="overflow-x-auto"><table className="imports-table"><thead><tr>{["Row","Order reference","Status / SKU","Date","Amount","Result"].map(h=><th className="bg-surface-container-low p-2" key={h}>{h}</th>)}</tr></thead><tbody>{preview.rows.map(r=><tr className="border-t border-outline-variant" key={`${r.rowNumber}-${r.rowHash}`}><td className="p-2">{r.rowNumber}</td><td className="p-2 font-mono">{r.orderReference||"—"}</td><td className="p-2">{String(r.data.status??r.data.sku??"—")}</td><td className="p-2">{String(r.data.orderDate??r.data.paymentDate??"—")}</td><td className="p-2">{typeof r.data.estimatedSettlement==="number"?formatINR(r.data.estimatedSettlement):typeof r.data.discountedAmount==="number"?formatINR(r.data.discountedAmount):"—"}</td><td className="p-2"><Badge tone={r.issues.length||r.conflict||r.unmatched||r.flags?.length?"warning":r.skipped?"neutral":"success"}>{r.issues.length?r.issues.join(" "):r.conflict?"Conflict":r.unmatched?"Unmatched order":r.flags?.[0]??(r.skipped?"Skipped":"Add")}</Badge></td></tr>)}</tbody></table></div>
    </Card>:null}
    <div id="import-history" className="scroll-mt-20"><Card><CardHeader title="Previous import results" description="Most recent 50 batches for this workspace." />{history.length?<div className="overflow-x-auto"><table className="imports-table"><thead><tr>{["File","Type","Imported","Added","Skipped","Flagged"].map(x=><th className="p-3" key={x}>{x}</th>)}</tr></thead><tbody>{history.map((b,i)=><tr className="border-t border-outline-variant" key={String(b.id??i)}><td className="p-3">{String(b.file_name)}</td><td className="p-3">{String(b.import_kind)}</td><td className="p-3">{new Date(String(b.created_at)).toLocaleString()}</td><td className="p-3">{String(b.rows_added)}</td><td className="p-3">{String(b.rows_skipped)}</td><td className="p-3">{String(b.rows_flagged)}</td></tr>)}</tbody></table></div>:<p className="p-5 text-sm text-on-surface-variant">No Meesho imports yet.</p>}</Card></div>
  </div>;
}
