import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function ownerContext() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in to manage CA month packs.");
  const { data: member, error } = await supabase.from("workspace_members").select("workspace_id,role").eq("user_id",user.id).eq("status","active").limit(1).maybeSingle();
  if (error || !member || member.role !== "owner") throw new Error("Only the workspace owner can export or lock a CA month.");
  return { supabase, workspaceId: String(member.workspace_id) };
}

function validMonth(value: string) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(value); }

export async function GET(request: Request) {
  try {
    const month = new URL(request.url).searchParams.get("month") ?? "";
    if (!validMonth(month)) return NextResponse.json({error:"Choose a valid month."},{status:400});
    const {supabase,workspaceId}=await ownerContext();
    const {data,error}=await supabase.rpc("get_ca_month_pack",{p_workspace_id:workspaceId,p_month_start:`${month}-01`});
    if(error)throw error;
    return NextResponse.json(data);
  } catch(e) { return NextResponse.json({error:e instanceof Error?e.message:"Could not load CA month pack."},{status:400}); }
}

export async function POST(request: Request) {
  try {
    const body=await request.json() as {month?:unknown;action?:unknown;reason?:unknown};
    const month=String(body.month??"");const action=String(body.action??"");
    if(!validMonth(month)||!(["lock","unlock"].includes(action)))return NextResponse.json({error:"Choose a valid month and action."},{status:400});
    const {supabase,workspaceId}=await ownerContext();
    const {data,error}=action==="lock"
      ? await supabase.rpc("lock_ca_month",{p_workspace_id:workspaceId,p_month_start:`${month}-01`})
      : await supabase.rpc("unlock_ca_month",{p_workspace_id:workspaceId,p_month_start:`${month}-01`,p_reason:String(body.reason??"")});
    if(error)throw error;
    return NextResponse.json(data);
  } catch(e) { return NextResponse.json({error:e instanceof Error?e.message:"Could not change CA month lock."},{status:400}); }
}
