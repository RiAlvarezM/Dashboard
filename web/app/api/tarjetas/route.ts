import { NextRequest, NextResponse } from "next/server";
import { getTarjetas, saveTarjetas } from "@/lib/data";
import { getAuthenticatedClient } from "@/app/api/lib";
import type { TarjetasData } from "@/types";

export async function GET(req: NextRequest) {
  try {
    const client = getAuthenticatedClient(req);
    return NextResponse.json(await getTarjetas(client));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const incoming = (await req.json()) as Partial<TarjetasData>;
    const client = getAuthenticatedClient(req);
    const current = await getTarjetas(client);
    const merged: TarjetasData = {
      tarjetas: incoming.tarjetas ?? current.tarjetas,
      fuentes_disponible: incoming.fuentes_disponible ?? current.fuentes_disponible,
    };
    await saveTarjetas(merged, client);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
