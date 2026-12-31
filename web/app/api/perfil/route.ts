import { NextRequest, NextResponse } from "next/server";
import { getPerfil, savePerfil } from "@/lib/data";
import type { PerfilConfig } from "@/types";

export async function GET() {
  try {
    return NextResponse.json(await getPerfil());
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const data = (await req.json()) as PerfilConfig;
    await savePerfil(data);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
