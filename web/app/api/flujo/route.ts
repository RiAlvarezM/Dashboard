import { NextRequest, NextResponse } from "next/server";
import { getFlows, saveFlows } from "@/lib/data";
import { getAuthenticatedClient } from "@/app/api/lib";
import type { Flow } from "@/types";

export async function GET(req: NextRequest) {
  try {
    const client = getAuthenticatedClient(req);
    return NextResponse.json(await getFlows(client));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const flows = (await req.json()) as Flow[];
    const client = getAuthenticatedClient(req);
    await saveFlows(flows, client);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
