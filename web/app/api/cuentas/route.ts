import { NextRequest, NextResponse } from "next/server";
import { getCuentas, saveCuentas, getPropiedades, getVehiculos } from "@/lib/data";
import { getAuthenticatedClient } from "@/app/api/lib";
import { calcularAutomovilesFromList } from "@/lib/calculations";
import type { Cuenta } from "@/types";

export async function GET(req: NextRequest) {
  try {
    const client = getAuthenticatedClient(req);
    const [cuentas, propiedades, vehiculos] = await Promise.all([
      getCuentas(client),
      getPropiedades(client),
      getVehiculos(client),
    ]);
    const automoviles = calcularAutomovilesFromList(vehiculos);
    return NextResponse.json({ cuentas, propiedades, automoviles });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const cuentas = (await req.json()) as Cuenta[];
    const client = getAuthenticatedClient(req);
    await saveCuentas(cuentas, client);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
