import { NextRequest, NextResponse } from "next/server";
import { getPropiedades, savePropiedades } from "@/lib/data";
import type { Propiedad } from "@/types";

export async function GET() {
  try {
    return NextResponse.json(await getPropiedades());
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const data = (await req.json()) as Propiedad[];
    await savePropiedades(data);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
