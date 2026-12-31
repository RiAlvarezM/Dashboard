import { NextRequest, NextResponse } from "next/server";
import { getNetWorthDB, appendNetWorthRecord, deleteNetWorthRecord } from "@/lib/data";
import { getAuthenticatedClient } from "@/app/api/lib";
import type { NetWorthRecord } from "@/types";

export async function GET(req: NextRequest) {
  try {
    const client = getAuthenticatedClient(req);
    return NextResponse.json(await getNetWorthDB(client));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Pick<
      NetWorthRecord,
      "Fecha" | "Ahorro" | "Inversion" | "Jubilacion" | "Deuda" | "Prestamo"
    >;
    const client = getAuthenticatedClient(req);
    await appendNetWorthRecord(body, client);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { fecha } = (await req.json()) as { fecha: string };
    const client = getAuthenticatedClient(req);
    await deleteNetWorthRecord(fecha, client);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
