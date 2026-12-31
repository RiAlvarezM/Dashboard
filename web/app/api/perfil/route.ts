import { NextRequest, NextResponse } from "next/server";
import { getPerfil, savePerfil } from "@/lib/data";
import { getAuthenticatedClient } from "@/app/api/lib";
import type { PerfilConfig } from "@/types";

export async function GET(req: NextRequest) {
  try {
    const client = getAuthenticatedClient(req);
    return NextResponse.json(await getPerfil(client));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const data = (await req.json()) as PerfilConfig;
    const client = getAuthenticatedClient(req);
    await savePerfil(data, client);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
