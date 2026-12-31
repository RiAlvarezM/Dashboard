import { NextRequest, NextResponse } from "next/server";
import { getVehiculos, saveVehiculos } from "@/lib/data";
import type { Vehiculo } from "@/types";

export async function GET() {
  try {
    return NextResponse.json(await getVehiculos());
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const data = (await req.json()) as Vehiculo[];
    await saveVehiculos(data);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
