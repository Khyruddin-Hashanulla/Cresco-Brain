import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";
  const basis = url.searchParams.get("basis") ?? "order";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || !["order","delivery","payment"].includes(basis)) {
    return NextResponse.json({ error: "Choose valid dates and a date basis." },{status:400});
  }
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user)return NextResponse.json({error:"Sign in to view marketplace summaries."},{status:401});
  const {data:member,error:memberError}=await supabase.from("workspace_members").select("role").eq("user_id",user.id).eq("status","active").limit(1).maybeSingle();
  if(memberError||!member)return NextResponse.json({error:"No active workspace."},{status:403});
  if(member.role!=="owner")return NextResponse.json({available:false,reason:"Marketplace import summaries are restricted to the workspace owner."});
  const {data,error}=await supabase.rpc("meesho_sales_period",{p_from:from,p_to:to,p_basis:basis});
  if(error)return NextResponse.json({error:error.message},{status:400});
  return NextResponse.json(data);
}
