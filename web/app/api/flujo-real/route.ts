import { NextRequest, NextResponse } from "next/server";
import { verifyFirebaseToken } from "@/app/api/lib";
import { DEFAULT_REGLAS_CLASIFICACION } from "@/lib/expense-parser";
import type { ReglaClasificacion, Transaccion } from "@/types";

export async function GET(req: NextRequest) {
  try {
    const { admin, decoded, error } = await verifyFirebaseToken(req);
    if (!admin) {
      return NextResponse.json(
        { error: error || "Firebase Admin SDK no configurado en el servidor" },
        { status: 503 }
      );
    }
    if (!decoded) {
      return NextResponse.json({ error: error || "No autenticado" }, { status: 401 });
    }

    const [txSnap, rulesDoc] = await Promise.all([
      admin.db.collection("transacciones_meses").get(),
      admin.db.collection("config").doc("reglas_clasificacion").get(),
    ]);

    const rows: Transaccion[] = [];
    for (const d of txSnap.docs) {
      const items = (d.data()?.items as Transaccion[]) || [];
      rows.push(...items);
    }
    rows.sort((a, b) => b.fecha.localeCompare(a.fecha));

    const rules = rulesDoc.exists
      ? ((rulesDoc.data()?.value as ReglaClasificacion[]) || DEFAULT_REGLAS_CLASIFICACION)
      : DEFAULT_REGLAS_CLASIFICACION;

    return NextResponse.json({ rows, rules });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    );
  }
}
