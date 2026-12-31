import { NextRequest, NextResponse } from "next/server";
import { getBudget, saveBudget } from "@/lib/data";
import { getAuthenticatedClient } from "@/app/api/lib";
import type { Budget } from "@/types";

export async function GET(req: NextRequest) {
  try {
    const client = getAuthenticatedClient(req);
    return NextResponse.json(await getBudget(client));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const budget = (await req.json()) as Budget;
    const client = getAuthenticatedClient(req);
    await saveBudget(budget, client);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
