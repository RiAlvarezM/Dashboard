import { NextRequest, NextResponse } from "next/server";
import { getTarjetas, saveTarjetas } from "@/lib/data";
import type { TarjetasData } from "@/types";

export async function GET() {
  try {
    return NextResponse.json(await getTarjetas());
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const incoming = (await req.json()) as Partial<TarjetasData>;
    const current = await getTarjetas();
    await saveTarjetas({
      tarjetas: incoming.tarjetas ?? current.tarjetas,
      fuentes_disponible: incoming.fuentes_disponible ?? current.fuentes_disponible,
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
