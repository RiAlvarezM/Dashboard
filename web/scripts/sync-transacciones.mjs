#!/usr/bin/env node
/**
 * sync-transacciones.mjs
 * Carga y concilia masivamente el CSV del app de gastos en Firebase Firestore (networth-algam-dev).
 * Usa buckets mensuales (transacciones_meses/{YYYY-MM}) para guardar 25,000+ filas en ~102 documentos.
 *
 * Uso (desde web/):
 *   npm run sync:transacciones -- data/data_completa.csv
 *
 * Credenciales admitidas:
 *   1. Archivo JSON de Service Account en web/data/firebase-service-account.json
 *   2. FIREBASE_SERVICE_ACCOUNT_KEY en web/.env.local (JSON o base64)
 *   3. FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY en web/.env.local
 */

import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { readFileSync, existsSync } from "fs";
import { resolve } from "path";
import {
  parseExpenseAppCSV,
  conciliarImportacion,
  DEFAULT_REGLAS_CLASIFICACION,
} from "../lib/expense-parser.ts";

// Cargar .env.local
const envPath = resolve(process.cwd(), ".env.local");
if (existsSync(envPath)) {
  const envContent = readFileSync(envPath, "utf-8");
  for (const rawLine of envContent.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
    if (key && !process.env[key]) {
      process.env[key] = val;
    }
  }
}

function loadServiceAccount() {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  if (rawJson && !rawJson.includes("TU-")) {
    const text = rawJson.trim().startsWith("{")
      ? rawJson
      : Buffer.from(rawJson, "base64").toString("utf-8");
    return JSON.parse(text);
  }
  if (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
    return {
      project_id:
        process.env.FIREBASE_PROJECT_ID ||
        process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
        "networth-algam-dev",
      client_email: process.env.FIREBASE_CLIENT_EMAIL,
      private_key: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
    };
  }
  const candidates = [
    process.env.GOOGLE_APPLICATION_CREDENTIALS,
    resolve(process.cwd(), "data/firebase-service-account.json"),
    resolve(process.cwd(), "firebase-service-account.json"),
  ].filter(Boolean);
  for (const p of candidates) {
    if (existsSync(p)) {
      return JSON.parse(readFileSync(p, "utf-8"));
    }
  }
  return null;
}

const sa = loadServiceAccount();
if (!sa) {
  console.error("❌ No se encontraron credenciales de Firebase Admin.");
  console.error("   Descarga la llave privada JSON en Firebase Console:");
  console.error("   https://console.firebase.google.com/project/networth-algam-dev/settings/serviceaccounts/adminsdk");
  console.error("   y guárdala en: web/data/firebase-service-account.json");
  process.exit(1);
}

const csvArg = process.argv[2] || "data/data_completa.csv";
const csvPath = resolve(process.cwd(), csvArg);
if (!existsSync(csvPath)) {
  console.error(`❌ Archivo CSV no encontrado: ${csvPath}`);
  process.exit(1);
}

const projectId = sa.project_id || sa.projectId || "networth-algam-dev";
const app = initializeApp({
  credential: cert({
    projectId,
    clientEmail: sa.client_email || sa.clientEmail,
    privateKey: (sa.private_key || sa.privateKey).replace(/\\n/g, "\n"),
  }),
  projectId,
});

const db = getFirestore(app);
const TX_COL = "transacciones_meses";

function sanitizeTx(r) {
  return {
    id: r.id,
    fecha: String(r.fecha),
    tipo_origen: r.tipo_origen,
    tipo_real: r.tipo_real,
    categoria: r.categoria || "",
    subcategoria: r.subcategoria || "",
    monto: Number(r.monto) || 0,
    cuenta: r.cuenta || "",
    ...(r.cuenta_destino ? { cuenta_destino: r.cuenta_destino } : {}),
    ...(r.beneficiario ? { beneficiario: r.beneficiario } : {}),
    ...(r.notas ? { notas: r.notas } : {}),
    ...(r.device ? { device: r.device } : {}),
    clasificacion_manual: Boolean(r.clasificacion_manual),
  };
}

async function main() {
  console.log(`🔥 Conectado a Firebase Firestore: ${projectId}`);
  console.log(`📂 Leyendo CSV: ${csvPath}`);
  const csvText = readFileSync(csvPath, "utf-8");
  const now = new Date().toISOString();

  // 1. Guardar reglas de clasificación (incluyendo SIACAP -> Inversión)
  console.log("⚙️  Guardando reglas de clasificación en config/reglas_clasificacion...");
  await db.collection("config").doc("reglas_clasificacion").set({
    value: DEFAULT_REGLAS_CLASIFICACION,
    updated_at: now,
  });

  // 2. Parsear CSV
  const parsed = parseExpenseAppCSV(csvText, DEFAULT_REGLAS_CLASIFICACION);
  console.log(
    `📊 Parseadas ${parsed.transacciones.length} filas (${parsed.stats.fechaMin} → ${parsed.stats.fechaMax}):`
  );
  console.log(
    `   Ingresos: ${parsed.stats.ingresos} (B/. ${parsed.stats.montoIngresos.toFixed(2)}) | Gastos Reales: ${parsed.stats.gastosReales} (B/. ${parsed.stats.montoGastosReales.toFixed(2)}) | Inversiones: ${parsed.stats.inversiones} (B/. ${parsed.stats.montoInversiones.toFixed(2)}) | Transf.: ${parsed.stats.transferencias}`
  );

  // 3. Leer buckets existentes en Firestore para conciliar sin sobrescribir cambios manuales
  console.log("🔍 Leyendo meses existentes en Firestore para conciliar...");
  const snap = await db.collection(TX_COL).get();
  const existing = [];
  for (const d of snap.docs) {
    const items = d.data()?.items || [];
    existing.push(...items);
  }

  const recon = conciliarImportacion(parsed.transacciones, existing);
  console.log(
    `🤝 Conciliación: ${recon.nuevos.length} nuevos | ${recon.exactos.length} exactos (omitidos) | ${recon.conflictos.length} conflictos (omitidos)`
  );

  const ruleUpdates = recon.exactos
    .filter(({ incoming, existing: ex }) => !ex.clasificacion_manual && incoming.tipo_real !== ex.tipo_real)
    .map(({ incoming }) => incoming);

  const toApply = [...recon.nuevos, ...ruleUpdates];
  if (toApply.length === 0) {
    console.log("✅ Todo ya estaba sincronizado en Firestore.");
    return;
  }

  // 4. Reconstruir buckets mensuales afectados y escribir en batch
  const mergedByMonth = new Map();
  for (const ex of existing) {
    const m = ex.fecha.slice(0, 7);
    if (!mergedByMonth.has(m)) mergedByMonth.set(m, new Map());
    mergedByMonth.get(m).set(ex.id, sanitizeTx(ex));
  }
  const touchedMonths = new Set();
  for (const tx of toApply) {
    const m = tx.fecha.slice(0, 7);
    if (!mergedByMonth.has(m)) mergedByMonth.set(m, new Map());
    mergedByMonth.get(m).set(tx.id, sanitizeTx(tx));
    touchedMonths.add(m);
  }

  const monthsList = Array.from(touchedMonths).sort();
  console.log(`🚀 Escribiendo ${monthsList.length} documentos mensuales (${toApply.length} movimientos)...`);

  const BATCH_LIMIT = 50;
  for (let i = 0; i < monthsList.length; i += BATCH_LIMIT) {
    const slice = monthsList.slice(i, i + BATCH_LIMIT);
    const batch = db.batch();
    for (const m of slice) {
      const items = Array.from(mergedByMonth.get(m).values()).sort((a, b) =>
        b.fecha.localeCompare(a.fecha)
      );
      batch.set(db.collection(TX_COL).doc(m), {
        month: m,
        count: items.length,
        items,
        updated_at: now,
      });
    }
    await batch.commit();
    console.log(`   ... ${Math.min(i + slice.length, monthsList.length)} / ${monthsList.length} meses guardados`);
  }

  // 5. Verificación final
  const verifySnap = await db.collection(TX_COL).get();
  let totalRows = 0;
  for (const d of verifySnap.docs) {
    totalRows += Number(d.data()?.count) || (d.data()?.items?.length ?? 0);
  }

  console.log(`\n✅ ¡Sincronización a Firebase Firestore completada!`);
  console.log(`   Documentos mensuales en '${TX_COL}': ${verifySnap.size}`);
  console.log(`   Total de movimientos verificados: ${totalRows}`);
}

main().catch((err) => {
  console.error("❌ Error en sincronización:", err);
  process.exit(1);
});
