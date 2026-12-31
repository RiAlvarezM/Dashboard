import { NextRequest, NextResponse } from "next/server";
import { getPrestamos, savePrestamos } from "@/lib/data";
import { getAuthenticatedClient } from "@/app/api/lib";
import type { PrestamosData } from "@/types";

export async function GET(req: NextRequest) {
  try {
    const client = getAuthenticatedClient(req);
    return NextResponse.json(await getPrestamos(client));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = (await req.json()) as PrestamosData | { data: PrestamosData };
    const normalized: PrestamosData =
      "prestamos" in body && Array.isArray(body.prestamos)
        ? body
        : "data" in body && body.data?.prestamos
        ? body.data
        : { prestamos: [] };
    const client = getAuthenticatedClient(req);
    await savePrestamos(normalized, client);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
