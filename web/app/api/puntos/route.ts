import { NextRequest, NextResponse } from "next/server";
import { getPuntos, appendPuntosRecord } from "@/lib/data";
import { getAuthenticatedClient } from "@/app/api/lib";
import type { PuntosRecord } from "@/types";

export async function GET(req: NextRequest) {
  try {
    const client = getAuthenticatedClient(req);
    return NextResponse.json(await getPuntos(client));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const record = (await req.json()) as PuntosRecord;
    const client = getAuthenticatedClient(req);
    await appendPuntosRecord(record, client);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
