#!/usr/bin/env node
/**
 * sync-transacciones.mjs
 * Carga y concilia masivamente el CSV del app de gastos en Supabase.
 *
 * Uso (desde web/):
 *   node --experimental-strip-types scripts/sync-transacciones.mjs data/data_completa.csv
 */

import { createClient } from "@supabase/supabase-js";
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

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SERVICE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error("❌ Faltan variables de entorno en web/.env.local:");
  console.error("   NEXT_PUBLIC_SUPABASE_URL");
  console.error("   SUPABASE_SERVICE_ROLE_KEY (recomendado para carga masiva)");
  process.exit(1);
}

const csvArg = process.argv[2] || "data/data_completa.csv";
const csvPath = resolve(process.cwd(), csvArg);
if (!existsSync(csvPath)) {
  console.error(`❌ Archivo CSV no encontrado: ${csvPath}`);
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function main() {
  console.log(`📂 Leyendo CSV: ${csvPath}`);
  const csvText = readFileSync(csvPath, "utf-8");

  // 1. Verificar que existe la tabla transacciones
  const { error: probeErr } = await supabase.from("transacciones").select("id").limit(1);
  if (probeErr) {
    if (probeErr.code === "42P01" || probeErr.message?.includes("does not exist")) {
      console.error("❌ La tabla 'transacciones' no existe en Supabase.");
      console.error("   Ejecuta web/db/schema-supabase.sql en el SQL Editor de Supabase primero.");
    } else {
      console.error("❌ Error conectando a Supabase:", probeErr.message);
    }
    process.exit(1);
  }

  // 2. Sincronizar reglas de clasificación (incluyendo SIACAP -> Inversión)
  console.log("⚙️  Sincronizando reglas de clasificación...");
  const now = new Date().toISOString();
  await supabase
    .from("config")
    .upsert({ key: "reglas_clasificacion", value: DEFAULT_REGLAS_CLASIFICACION, updated_at: now }, { onConflict: "key" });

  const { error: rulesTableErr } = await supabase
    .from("reglas_clasificacion")
    .upsert(
      DEFAULT_REGLAS_CLASIFICACION.map((r) => ({ ...r, updated_at: now })),
      { onConflict: "id" }
    );
  if (rulesTableErr && rulesTableErr.code !== "42P01") {
    console.warn("⚠️  Aviso en reglas_clasificacion:", rulesTableErr.message);
  }

  // 3. Parsear CSV con las reglas activas
  const parsed = parseExpenseAppCSV(csvText, DEFAULT_REGLAS_CLASIFICACION);
  console.log(
    `📊 Parseadas ${parsed.transacciones.length} filas (${parsed.stats.fechaMin} → ${parsed.stats.fechaMax}):`
  );
  console.log(
    `   Ingresos: ${parsed.stats.ingresos} (B/. ${parsed.stats.montoIngresos.toFixed(2)}) | Gastos Reales: ${parsed.stats.gastosReales} (B/. ${parsed.stats.montoGastosReales.toFixed(2)}) | Inversiones: ${parsed.stats.inversiones} (B/. ${parsed.stats.montoInversiones.toFixed(2)}) | Transf.: ${parsed.stats.transferencias}`
  );

  // 4. Leer existentes para conciliar sin sobrescribir clasificaciones manuales
  console.log("🔍 Leyendo movimientos existentes en Supabase para conciliar...");
  const existing = [];
  const pageSize = 1000;
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from("transacciones")
      .select("id, fecha, tipo_origen, tipo_real, categoria, subcategoria, monto, cuenta, cuenta_destino, beneficiario, notas, device, clasificacion_manual")
      .range(from, from + pageSize - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    existing.push(
      ...data.map((r) => ({
        ...r,
        monto: Number(r.monto) || 0,
      }))
    );
    if (data.length < pageSize) break;
    from += pageSize;
  }

  const recon = conciliarImportacion(parsed.transacciones, existing);
  console.log(
    `🤝 Conciliación: ${recon.nuevos.length} nuevos | ${recon.exactos.length} exactos (omitidos) | ${recon.conflictos.length} conflictos (omitidos por seguridad)`
  );

  // También actualizar SIACAP en existentes si no fueron editados manualmente
  const siacapToUpdate = recon.exactos
    .filter(
      ({ incoming, existing: ex }) =>
        !ex.clasificacion_manual && incoming.tipo_real !== ex.tipo_real
    )
    .map(({ incoming }) => incoming);

  const toUpsert = [...recon.nuevos, ...siacapToUpdate];
  if (toUpsert.length === 0) {
    console.log("✅ Todo ya estaba sincronizado. No hubo filas nuevas para subir.");
    return;
  }

  // 5. Subida por lotes de 500
  const CHUNK_SIZE = 500;
  let uploaded = 0;
  console.log(`🚀 Subiendo ${toUpsert.length} filas en lotes de ${CHUNK_SIZE}...`);
  for (let i = 0; i < toUpsert.length; i += CHUNK_SIZE) {
    const chunk = toUpsert.slice(i, i + CHUNK_SIZE).map((r) => ({
      id: r.id,
      fecha: r.fecha,
      tipo_origen: r.tipo_origen,
      tipo_real: r.tipo_real,
      categoria: r.categoria,
      subcategoria: r.subcategoria,
      monto: Number(r.monto) || 0,
      cuenta: r.cuenta || "",
      cuenta_destino: r.cuenta_destino || "",
      beneficiario: r.beneficiario || "",
      notas: r.notas || "",
      device: r.device || "",
      clasificacion_manual: Boolean(r.clasificacion_manual),
      updated_at: now,
    }));

    const { error } = await supabase
      .from("transacciones")
      .upsert(chunk, { onConflict: "id" });

    if (error) {
      console.error(`❌ Error en lote ${i}-${i + chunk.length}:`, error.message);
      process.exit(1);
    }
    uploaded += chunk.length;
    if (uploaded % 2500 === 0 || uploaded === toUpsert.length) {
      console.log(`   ... ${uploaded} / ${toUpsert.length} filas subidas`);
    }
  }

  // 6. Verificación final de conteo en Supabase
  const { count, error: countErr } = await supabase
    .from("transacciones")
    .select("*", { count: "exact", head: true });
  if (countErr) throw countErr;

  console.log(`\n✅ ¡Sincronización completada!`);
  console.log(`   Total verificado en tabla 'transacciones': ${count} filas.`);
}

main().catch((err) => {
  console.error("❌ Error inesperado:", err);
  process.exit(1);
});
