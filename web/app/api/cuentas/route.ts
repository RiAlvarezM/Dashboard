import { NextRequest, NextResponse } from "next/server";
import { getCuentas, saveCuentas, getPropiedades, getVehiculos } from "@/lib/data";
import { calcularAutomovilesFromList } from "@/lib/calculations";
import type { Cuenta } from "@/types";

export async function GET() {
  try {
    const [cuentas, propiedades, vehiculos] = await Promise.all([
      getCuentas(),
      getPropiedades(),
      getVehiculos(),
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
    await saveCuentas(cuentas);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
