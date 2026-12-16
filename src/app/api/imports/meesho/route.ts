import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { classifyImportRows, parseMeeshoFile } from "@/lib/meesho-import";

const MAX_BYTES = 15 * 1024 * 1024;

async function context() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in to import Meesho reports.");
  const { data: member, error } = await supabase.from("workspace_members").select("workspace_id,role").eq("user_id",user.id).eq("status","active").limit(1).maybeSingle();
  if (error || !member || member.role !== "owner") throw new Error("Only a workspace owner can import Meesho reports.");
  return { supabase, workspaceId: String(member.workspace_id) };
}

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const intent = String(form.get("intent") ?? "preview");
    const kind = String(form.get("kind") ?? "");
    const file = form.get("file");
    if (kind !== "orders" && kind !== "payments") return NextResponse.json({ error: "Choose orders or payments." }, { status: 400 });
    if (!(file instanceof File) || file.size === 0 || file.size > MAX_BYTES) return NextResponse.json({ error: "Choose a non-empty file smaller than 15 MB." }, { status: 400 });
    const parsed = parseMeeshoFile(Buffer.from(await file.arrayBuffer()), kind);
    if (intent === "preview") {
      const { supabase, workspaceId } = await context();
      const { data: batches, error: batchError } = await supabase.from("meesho_import_batches").select("id").eq("workspace_id",workspaceId).eq("import_kind",kind).eq("file_sha256",parsed.fileHash).limit(1);
      if (batchError) throw batchError;
      const alreadyImported = Boolean(batches?.length);
      const refs = [...new Set(parsed.rows.map((r) => r.orderReference).filter(Boolean))];
      const { data: known, error } = await supabase.from("meesho_import_rows").select("order_reference,row_sha256,import_kind").eq("workspace_id",workspaceId).in("order_reference",refs);
      if (error) throw error;
      const knownRefs = new Set((known ?? []).filter((r) => r.import_kind === "orders").map((r) => String(r.order_reference)));
      const knownHashes = new Set((known ?? []).filter((r) => r.import_kind === kind).map((r) => String(r.row_sha256)));
      const normalized = classifyImportRows(parsed.rows,kind,alreadyImported,knownHashes,knownRefs);
      const project = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").host;
      return NextResponse.json({ project, fileHash: parsed.fileHash, kind, fileName: file.name, rows: normalized, added: normalized.filter((r) => !r.skipped && !r.issues.length).length, skipped: normalized.filter((r) => r.skipped).length, duplicates: parsed.duplicateRows, unmatched: normalized.filter((r) => r.unmatched).length, errors: parsed.errors, alreadyImported });
    }
    if (intent !== "commit") return NextResponse.json({ error: "Unknown import action." }, { status: 400 });
    if (parsed.errors.length) return NextResponse.json({ error: "Import has validation errors; correct the source file and preview again.", errors: parsed.errors }, { status: 422 });
    const { supabase, workspaceId } = await context();
    const { data, error } = await supabase.rpc("commit_meesho_import", { p_workspace_id: workspaceId, p_kind: kind, p_file_name: file.name, p_file_hash: parsed.fileHash, p_rows: parsed.rows.map(({ rowNumber, rowHash, orderReference, data, issues, flags }) => ({ rowNumber, rowHash, orderReference, data, flags: [...(flags ?? []), ...issues] })) });
    if (error) throw error;
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not process the report." }, { status: 400 });
  }
}

export async function GET() {
  try {
    const { supabase, workspaceId } = await context();
    const { data, error } = await supabase.from("meesho_import_batches").select("id,import_kind,file_name,rows_added,rows_skipped,rows_flagged,created_at").eq("workspace_id",workspaceId).order("created_at",{ascending:false}).limit(50);
    if (error) throw error;
    return NextResponse.json({ batches: data ?? [] });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load import history." },{status:400}); }
}
