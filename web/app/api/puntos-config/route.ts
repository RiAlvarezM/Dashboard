import { NextRequest, NextResponse } from "next/server";
import { getPuntosConfig, savePuntosConfig } from "@/lib/data";
import type { PuntosData } from "@/types";

export async function GET() {
  try {
    return NextResponse.json(await getPuntosConfig());
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const data = (await req.json()) as PuntosData;
    await savePuntosConfig(data);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
