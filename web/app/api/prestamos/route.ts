import { NextRequest, NextResponse } from "next/server";
import { getPrestamos, savePrestamos } from "@/lib/data";
import type { PrestamosData } from "@/types";

export async function GET() {
  try {
    return NextResponse.json(await getPrestamos());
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
    await savePrestamos(normalized);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
