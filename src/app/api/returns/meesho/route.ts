import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function activeWorkspace(write=false){
  const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)throw new Error("Sign in first.");
  const {data:member,error}=await supabase.from("workspace_members").select("workspace_id,role").eq("user_id",user.id).eq("status","active").limit(1).maybeSingle();
  if(error||!member||!(["owner","staff"].includes(member.role)))throw new Error("You do not have permission to manage return inspections.");
  if(write&&!(["owner","staff"].includes(member.role)))throw new Error("Stock write access required.");
  return {supabase,workspaceId:String(member.workspace_id)};
}
export async function GET(){try{const {supabase,workspaceId}=await activeWorkspace();const [{data,error},{data:inspections, error:inspectionError}]=await Promise.all([supabase.rpc("meesho_return_queue",{p_workspace_id:workspaceId}),supabase.from("meesho_return_inspections").select("id,order_reference,return_type,received_qty,resellable_qty,damaged_qty,other_unsellable_qty,reason,received_date,credit_note_needed,inspected_at").eq("workspace_id",workspaceId).order("inspected_at",{ascending:false}).limit(50)]);if(error)throw error;if(inspectionError)throw inspectionError;return NextResponse.json({returns:data??[],inspections:inspections??[]});}catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Could not load return queue."},{status:400});}}
export async function POST(request:Request){try{const {supabase,workspaceId}=await activeWorkspace(true);const body=await request.json() as Record<string,unknown>;
  const source=String(body.sourceRowId??"");const date=String(body.receivedDate??"");const received=Number(body.receivedQty);const resellable=Number(body.resellableQty);const damaged=Number(body.damagedQty);const other=Number(body.otherUnsellableQty??0);const reason=String(body.reason??"").trim();
  if(!/^[0-9a-f-]{36}$/i.test(source)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||![received,resellable,damaged,other].every(Number.isFinite))throw new Error("Return details are invalid.");
  const {data,error}=await supabase.rpc("inspect_meesho_return",{p_workspace_id:workspaceId,p_source_row_id:source,p_inspection_id:crypto.randomUUID(),p_receipt_adjustment_id:crypto.randomUUID(),p_writeoff_adjustment_id:crypto.randomUUID(),p_received_date:date,p_received_qty:received,p_resellable_qty:resellable,p_damaged_qty:damaged,p_other_unsellable_qty:other,p_reason:reason});if(error)throw error;return NextResponse.json(data);
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Could not save return inspection."},{status:400});}}
