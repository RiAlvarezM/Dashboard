/**
 * data.ts — Firebase Firestore data access layer
 *
 * Colecciones en Firestore (networth-algam-dev):
 * - cuentas/{docId}
 * - networth/{YYYY-MM-DD}
 * - propiedades/{docId}
 * - flows/{id}
 * - puntos/{YYYY-MM-DD}
 * - config/{key}  (perfil, presupuesto, tarjetas, vehiculos, prestamos, puntos_config, reglas_clasificacion)
 * - transacciones_meses/{YYYY-MM}  (buckets mensuales: ~102 docs para 25k+ movimientos)
 * - user_profiles/{uid}
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  writeBatch,
  query,
  where,
} from "firebase/firestore";
import { db } from "./firebase";
import { getIdToken } from "./auth";
import { calcularPropiedades, calcularAutomovilesFromList } from "./calculations";
import { DEFAULT_REGLAS_CLASIFICACION } from "./expense-parser";
import type {
  Cuenta,
  NetWorthRecord,
  Budget,
  Flow,
  PuntosRecord,
  PuntosData,
  PuntoConfig,
  Propiedad,
  TarjetasData,
  PerfilConfig,
  Vehiculo,
  PrestamosData,
  Transaccion,
  ReglaClasificacion,
} from "@/types";

function slugId(input: string): string {
  return encodeURIComponent(input.trim()).replace(/%/g, "_");
}

export async function getAuthHeaders(): Promise<Record<string, string>> {
  const token = await getIdToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// ─── Config KV Helper ───────────────────────────────────────────────────────

async function getConfigValue<T>(key: string, fallback: T): Promise<T> {
  const snap = await getDoc(doc(db, "config", key));
  if (!snap.exists()) return fallback;
  const data = snap.data();
  if (data && "value" in data) return (data.value as T) ?? fallback;
  return (data as T) ?? fallback;
}

async function saveConfigValue<T>(key: string, value: T): Promise<void> {
  await setDoc(doc(db, "config", key), {
    value,
    updated_at: new Date().toISOString(),
  });
}

// ─── Cuentas ────────────────────────────────────────────────────────────────

export async function getCuentas(): Promise<Cuenta[]> {
  const snap = await getDocs(collection(db, "cuentas"));
  return snap.docs
    .map((d) => {
      const r = d.data();
      return {
        Categoria: (r.Categoria ?? r.categoria) as Cuenta["Categoria"],
        Nombre_Cuenta: String(r.Nombre_Cuenta ?? r.nombre_cuenta ?? ""),
        Monto_Objetivo: Number(r.Monto_Objetivo ?? r.monto_objetivo) || 0,
        Incluir: Boolean(r.Incluir ?? r.incluir ?? true),
        Ultimo_Valor: Number(r.Ultimo_Valor ?? r.ultimo_valor) || 0,
      };
    })
    .filter((c) => c.Nombre_Cuenta.length > 0)
    .sort((a, b) => a.Categoria.localeCompare(b.Categoria) || a.Nombre_Cuenta.localeCompare(b.Nombre_Cuenta));
}

export async function saveCuentas(cuentas: Cuenta[]): Promise<void> {
  const cleaned = cuentas
    .map((c) => ({
      Categoria: c.Categoria,
      Nombre_Cuenta: c.Nombre_Cuenta.trim(),
      Monto_Objetivo: Number(c.Monto_Objetivo) || 0,
      Incluir: Boolean(c.Incluir),
      Ultimo_Valor: Number(c.Ultimo_Valor) || 0,
      updated_at: new Date().toISOString(),
    }))
    .filter((c) => c.Nombre_Cuenta.length > 0);

  const existingSnap = await getDocs(collection(db, "cuentas"));
  const keepIds = new Set(cleaned.map((c) => slugId(c.Nombre_Cuenta)));

  const batch = writeBatch(db);
  for (const c of cleaned) {
    batch.set(doc(db, "cuentas", slugId(c.Nombre_Cuenta)), c);
  }
  for (const d of existingSnap.docs) {
    if (!keepIds.has(d.id)) {
      batch.delete(d.ref);
    }
  }
  await batch.commit();
}

// ─── Net Worth ───────────────────────────────────────────────────────────────

export async function getNetWorthDB(): Promise<NetWorthRecord[]> {
  const [snap, propiedades, vehiculos] = await Promise.all([
    getDocs(collection(db, "networth")),
    getPropiedades(),
    getVehiculos(),
  ]);

  return snap.docs
    .map((d) => {
      const r = d.data();
      const fechaStr = String(r.Fecha ?? r.fecha ?? d.id);
      const recordYear = parseInt(fechaStr.slice(0, 4), 10) || new Date().getFullYear();
      const propiedadesVal = calcularPropiedades(propiedades, fechaStr);
      const automovilesVal = calcularAutomovilesFromList(vehiculos, recordYear);
      const ahorro = Number(r.Ahorro ?? r.ahorro) || 0;
      const inversion = Number(r.Inversion ?? r.inversion) || 0;
      const jubilacion = Number(r.Jubilacion ?? r.jubilacion) || 0;
      const deuda = Number(r.Deuda ?? r.deuda) || 0;
      const prestamo = Number(r.Prestamo ?? r.prestamo) || 0;
      const Total = ahorro + inversion + jubilacion - deuda;
      const Disponible = ahorro - deuda;
      const Patrimonio = Total - prestamo + propiedadesVal + automovilesVal;
      return {
        Fecha: fechaStr,
        Ahorro: ahorro,
        Inversion: inversion,
        Jubilacion: jubilacion,
        Deuda: deuda,
        Prestamo: prestamo,
        Propiedades: propiedadesVal,
        Automoviles: automovilesVal,
        Total,
        Disponible,
        Patrimonio,
      };
    })
    .sort((a, b) => a.Fecha.localeCompare(b.Fecha));
}

export async function appendNetWorthRecord(
  record: Pick<NetWorthRecord, "Fecha" | "Ahorro" | "Inversion" | "Jubilacion" | "Deuda" | "Prestamo">
): Promise<void> {
  await setDoc(doc(db, "networth", record.Fecha), {
    Fecha: record.Fecha,
    Ahorro: Number(record.Ahorro) || 0,
    Inversion: Number(record.Inversion) || 0,
    Jubilacion: Number(record.Jubilacion) || 0,
    Deuda: Number(record.Deuda) || 0,
    Prestamo: Number(record.Prestamo) || 0,
    updated_at: new Date().toISOString(),
  });
}

export async function deleteNetWorthRecord(fecha: string): Promise<void> {
  await deleteDoc(doc(db, "networth", fecha));
}

// ─── Propiedades ────────────────────────────────────────────────────────────

export async function getPropiedades(): Promise<Propiedad[]> {
  const snap = await getDocs(collection(db, "propiedades"));
  return snap.docs
    .map((d) => {
      const r = d.data();
      return {
        Propiedad: String(r.Propiedad ?? r.propiedad ?? ""),
        Valor_Avaluo: Number(r.Valor_Avaluo ?? r.valor_avaluo) || 0,
        Fecha_Avaluo: String(r.Fecha_Avaluo ?? r.fecha_avaluo ?? ""),
      };
    })
    .filter((p) => p.Propiedad.length > 0)
    .sort((a, b) => a.Propiedad.localeCompare(b.Propiedad));
}

export async function savePropiedades(propiedades: Propiedad[]): Promise<void> {
  const cleaned = propiedades
    .map((p) => ({
      Propiedad: p.Propiedad.trim(),
      Valor_Avaluo: Number(p.Valor_Avaluo) || 0,
      Fecha_Avaluo: p.Fecha_Avaluo || new Date().toISOString().split("T")[0],
      updated_at: new Date().toISOString(),
    }))
    .filter((p) => p.Propiedad.length > 0);

  const existingSnap = await getDocs(collection(db, "propiedades"));
  const keepIds = new Set(cleaned.map((p) => slugId(p.Propiedad)));

  const batch = writeBatch(db);
  for (const p of cleaned) {
    batch.set(doc(db, "propiedades", slugId(p.Propiedad)), p);
  }
  for (const d of existingSnap.docs) {
    if (!keepIds.has(d.id)) {
      batch.delete(d.ref);
    }
  }
  await batch.commit();
}

// ─── Budget / Presupuesto ───────────────────────────────────────────────────

const DEFAULT_BUDGET: Budget = { ingresos: {}, gastos: {}, inversiones: {} };

export async function getBudget(): Promise<Budget> {
  const value = await getConfigValue<Budget>("presupuesto", DEFAULT_BUDGET);
  return {
    ingresos: value.ingresos || {},
    gastos: value.gastos || {},
    inversiones: value.inversiones || {},
    ...value,
  };
}

export async function saveBudget(budget: Budget): Promise<void> {
  await saveConfigValue("presupuesto", budget);
}

// ─── Flows / Flujo ──────────────────────────────────────────────────────────

export async function getFlows(): Promise<Flow[]> {
  const snap = await getDocs(collection(db, "flows"));
  return snap.docs.map((d) => {
    const r = d.data();
    return {
      id: String(r.id ?? d.id),
      kind: r.kind as Flow["kind"],
      name: String(r.name ?? ""),
      amount: Number(r.amount) || 0,
      frequency: r.frequency as Flow["frequency"],
      start_date: String(r.start_date ?? ""),
      end_date: r.end_date ?? undefined,
      day_of_month: r.day_of_month ?? undefined,
      notes: r.notes ?? undefined,
    };
  });
}

export async function saveFlows(flows: Flow[]): Promise<void> {
  const cleaned = flows.map((f, i) => ({
    id: f.id || `flow-${Date.now()}-${i}`,
    kind: f.kind,
    name: f.name.trim(),
    amount: Number(f.amount) || 0,
    frequency: f.frequency,
    start_date: f.start_date,
    end_date: f.end_date || null,
    day_of_month: f.day_of_month ?? null,
    notes: f.notes || null,
    updated_at: new Date().toISOString(),
  }));

  const existingSnap = await getDocs(collection(db, "flows"));
  const keepIds = new Set(cleaned.map((f) => f.id));

  const batch = writeBatch(db);
  for (const f of cleaned) {
    batch.set(doc(db, "flows", f.id), f);
  }
  for (const d of existingSnap.docs) {
    if (!keepIds.has(d.id)) {
      batch.delete(d.ref);
    }
  }
  await batch.commit();
}

// ─── Perfil ─────────────────────────────────────────────────────────────────

export const DEFAULT_PERFIL: PerfilConfig = {
  nombre: "Usuario",
  moneda: "B/.",
  locale: "es-PA",
  anio_nacimiento: 1990,
  jubilacion_defaults: {
    edad_retiro: 65,
    aporte_mensual: 500,
    aumento_anual: 3,
    retorno_anual: 7,
    meta_balance: 500000,
    pension_mensual: 800,
  },
};

export async function getPerfil(): Promise<PerfilConfig> {
  const parsed = await getConfigValue<PerfilConfig>("perfil", DEFAULT_PERFIL);
  return {
    ...DEFAULT_PERFIL,
    ...parsed,
    jubilacion_defaults: {
      ...DEFAULT_PERFIL.jubilacion_defaults,
      ...(parsed?.jubilacion_defaults || {}),
    },
  };
}

export async function savePerfil(data: PerfilConfig): Promise<void> {
  await saveConfigValue("perfil", data);
}

// ─── Vehículos ──────────────────────────────────────────────────────────────

const DEFAULT_VEHICULOS: Vehiculo[] = [
  { id: "v1", nombre: "Honda Civic", valor_original: 30000, anio_compra: 2018 },
  { id: "v2", nombre: "Honda CRV", valor_original: 17500, anio_compra: 2013 },
];

export async function getVehiculos(): Promise<Vehiculo[]> {
  return getConfigValue<Vehiculo[]>("vehiculos", DEFAULT_VEHICULOS);
}

export async function saveVehiculos(data: Vehiculo[]): Promise<void> {
  await saveConfigValue("vehiculos", data);
}

// ─── Puntos config ──────────────────────────────────────────────────────────

const DEFAULT_PUNTOS_CONFIG: PuntosData = {
  categorias: [
    { id: "Global_TC_GG", nombre: "Global TC (Graciela)", color: "#34d399", equivalencia_dolar: 0.01, grupo: "Tarjetas" },
    { id: "Global_MC_RA", nombre: "Global MC (Ricardo)", color: "#38bdf8", equivalencia_dolar: 0.01, grupo: "Tarjetas" },
    { id: "BAC_Visa", nombre: "BAC Visa", color: "#818cf8", equivalencia_dolar: 1, grupo: "Tarjetas" },
    { id: "Copa_RA", nombre: "Copa Miles (Ricardo)", color: "#fbbf24", equivalencia_dolar: 0.01, grupo: "Millas" },
    { id: "Copa_GG", nombre: "Copa Miles (Graciela)", color: "#fb923c", equivalencia_dolar: 0.01, grupo: "Millas" },
    { id: "Marriott", nombre: "Marriott Bonvoy", color: "#e879f9", equivalencia_dolar: 0.008, grupo: "Hoteles" },
    { id: "Otros", nombre: "Otros", color: "#94a3b8", equivalencia_dolar: 0, grupo: "Otros" },
  ],
  grupos: [
    { nombre: "Tarjetas", sub_label: "puntos acumulados" },
    { nombre: "Millas", color_stat: "text-amber-400", sub_label: "ConnectMiles" },
    { nombre: "Hoteles", color_stat: "text-pink-400", sub_label: "puntos hotel" },
    { nombre: "Otros", sub_label: "otros programas" },
  ],
};

export async function getPuntosConfig(): Promise<PuntosData> {
  const parsed = await getConfigValue<PuntosData>("puntos_config", DEFAULT_PUNTOS_CONFIG);
  const grupos = parsed.grupos?.length ? parsed.grupos : DEFAULT_PUNTOS_CONFIG.grupos;
  const categorias = (parsed.categorias || []).map((c: PuntoConfig) => ({
    ...c,
    grupo: c.grupo || "Otros",
    equivalencia_dolar: Number(c.equivalencia_dolar) || 0,
  }));
  return { categorias, grupos };
}

export async function savePuntosConfig(data: PuntosData): Promise<void> {
  await saveConfigValue("puntos_config", data);
}

// ─── Puntos DB ──────────────────────────────────────────────────────────────

export async function getPuntos(): Promise<PuntosRecord[]> {
  const snap = await getDocs(collection(db, "puntos"));
  return snap.docs
    .map((d) => {
      const r = d.data();
      const record: PuntosRecord = { Fecha: String(r.Fecha ?? d.id) };
      for (const [k, v] of Object.entries(r)) {
        if (k === "Fecha" || k === "updated_at") continue;
        record[k] = Number(v) || 0;
      }
      return record;
    })
    .sort((a, b) => a.Fecha.localeCompare(b.Fecha));
}

export async function appendPuntosRecord(record: PuntosRecord): Promise<void> {
  const { Fecha, ...cats } = record;
  await setDoc(doc(db, "puntos", Fecha), {
    Fecha,
    ...cats,
    updated_at: new Date().toISOString(),
  });
}

// ─── Tarjetas ───────────────────────────────────────────────────────────────

const DEFAULT_TARJETAS: TarjetasData = {
  tarjetas: [],
  fuentes_disponible: { categorias: ["Ahorro"], cuentas_extra: [] },
};

export async function getTarjetas(): Promise<TarjetasData> {
  const parsed = await getConfigValue<TarjetasData>("tarjetas", DEFAULT_TARJETAS);
  return {
    tarjetas: parsed?.tarjetas || [],
    fuentes_disponible: {
      categorias: parsed?.fuentes_disponible?.categorias || ["Ahorro"],
      cuentas_extra: parsed?.fuentes_disponible?.cuentas_extra || [],
    },
  };
}

export async function saveTarjetas(data: TarjetasData): Promise<void> {
  await saveConfigValue("tarjetas", data);
}

// ─── Préstamos ──────────────────────────────────────────────────────────────

export async function getPrestamos(): Promise<PrestamosData> {
  const raw = await getConfigValue<PrestamosData | { data?: PrestamosData }>(
    "prestamos",
    { prestamos: [] }
  );
  if (raw && "prestamos" in raw && Array.isArray(raw.prestamos)) {
    return raw as PrestamosData;
  }
  if (raw && "data" in raw && raw.data && Array.isArray(raw.data.prestamos)) {
    return raw.data;
  }
  return { prestamos: [] };
}

export async function savePrestamos(data: PrestamosData): Promise<void> {
  await saveConfigValue("prestamos", data);
}

// ─── Transacciones (Buckets Mensuales en Firestore: transacciones_meses/{YYYY-MM}) ─

const TX_MONTHS_COL = "transacciones_meses";

function sanitizeTx(r: Transaccion): Transaccion {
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

export async function getTransacciones(
  options?: { year?: number; month?: string }
): Promise<{ rows: Transaccion[]; tableMissing: boolean }> {
  const rows: Transaccion[] = [];

  if (options?.month) {
    const snap = await getDoc(doc(db, TX_MONTHS_COL, options.month));
    if (snap.exists()) {
      const items = (snap.data()?.items as Transaccion[]) || [];
      rows.push(...items.map(sanitizeTx));
    }
  } else if (options?.year) {
    const q = query(
      collection(db, TX_MONTHS_COL),
      where("month", ">=", `${options.year}-01`),
      where("month", "<=", `${options.year}-12`)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const items = (d.data()?.items as Transaccion[]) || [];
      rows.push(...items.map(sanitizeTx));
    }
  } else {
    const snap = await getDocs(collection(db, TX_MONTHS_COL));
    for (const d of snap.docs) {
      const items = (d.data()?.items as Transaccion[]) || [];
      rows.push(...items.map(sanitizeTx));
    }
  }

  rows.sort((a, b) => b.fecha.localeCompare(a.fecha));
  return { rows, tableMissing: false };
}

export async function upsertTransacciones(rows: Transaccion[]): Promise<number> {
  if (rows.length === 0) return 0;

  // Agrupar entrantes por mes YYYY-MM
  const incomingByMonth = new Map<string, Transaccion[]>();
  for (const r of rows) {
    const month = r.fecha.slice(0, 7);
    const list = incomingByMonth.get(month) || [];
    list.push(sanitizeTx(r));
    incomingByMonth.set(month, list);
  }

  const months = Array.from(incomingByMonth.keys());
  const now = new Date().toISOString();

  // Procesar en lotes de 20 meses para mantener batches ligeros
  for (let i = 0; i < months.length; i += 20) {
    const slice = months.slice(i, i + 20);
    const existingSnaps = await Promise.all(
      slice.map((m) => getDoc(doc(db, TX_MONTHS_COL, m)))
    );

    const batch = writeBatch(db);
    slice.forEach((m, idx) => {
      const existingItems = existingSnaps[idx].exists()
        ? ((existingSnaps[idx].data()?.items as Transaccion[]) || [])
        : [];

      const mergedMap = new Map<string, Transaccion>();
      for (const ex of existingItems) mergedMap.set(ex.id, ex);
      for (const inc of incomingByMonth.get(m) || []) mergedMap.set(inc.id, inc);

      const merged = Array.from(mergedMap.values()).sort((a, b) =>
        b.fecha.localeCompare(a.fecha)
      );

      batch.set(doc(db, TX_MONTHS_COL, m), {
        month: m,
        count: merged.length,
        items: merged,
        updated_at: now,
      });
    });

    await batch.commit();
  }

  return rows.length;
}

export async function updateTransaccion(
  id: string,
  patch: Partial<Transaccion>,
  fechaHint?: string
): Promise<void> {
  if (fechaHint) {
    const month = fechaHint.slice(0, 7);
    const ref = doc(db, TX_MONTHS_COL, month);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const items = ((snap.data()?.items as Transaccion[]) || []).map((t) =>
        t.id === id ? sanitizeTx({ ...t, ...patch }) : t
      );
      await setDoc(ref, {
        month,
        count: items.length,
        items,
        updated_at: new Date().toISOString(),
      });
      return;
    }
  }

  // Fallback: buscar en los meses si no se pasó fechaHint
  const snap = await getDocs(collection(db, TX_MONTHS_COL));
  for (const d of snap.docs) {
    const items = (d.data()?.items as Transaccion[]) || [];
    if (items.some((t) => t.id === id)) {
      const next = items.map((t) => (t.id === id ? sanitizeTx({ ...t, ...patch }) : t));
      await setDoc(d.ref, {
        month: d.id,
        count: next.length,
        items: next,
        updated_at: new Date().toISOString(),
      });
      return;
    }
  }
}

export async function deleteTransaccion(id: string, fechaHint?: string): Promise<void> {
  if (fechaHint) {
    const month = fechaHint.slice(0, 7);
    const ref = doc(db, TX_MONTHS_COL, month);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const items = ((snap.data()?.items as Transaccion[]) || []).filter((t) => t.id !== id);
      if (items.length === 0) {
        await deleteDoc(ref);
      } else {
        await setDoc(ref, {
          month,
          count: items.length,
          items,
          updated_at: new Date().toISOString(),
        });
      }
      return;
    }
  }

  await deleteTransaccionesByIds([id]);
}

export async function deleteTransaccionesByIds(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const delSet = new Set(ids);
  const snap = await getDocs(collection(db, TX_MONTHS_COL));
  const batch = writeBatch(db);
  let touched = 0;

  for (const d of snap.docs) {
    const items = (d.data()?.items as Transaccion[]) || [];
    const next = items.filter((t) => !delSet.has(t.id));
    if (next.length !== items.length) {
      touched++;
      if (next.length === 0) {
        batch.delete(d.ref);
      } else {
        batch.set(d.ref, {
          month: d.id,
          count: next.length,
          items: next,
          updated_at: new Date().toISOString(),
        });
      }
    }
  }

  if (touched > 0) await batch.commit();
}

// ─── Reglas de Clasificación (Gastos vs Inversiones) ────────────────────────

export async function getReglasClasificacion(): Promise<ReglaClasificacion[]> {
  const fromConfig = await getConfigValue<ReglaClasificacion[]>(
    "reglas_clasificacion",
    DEFAULT_REGLAS_CLASIFICACION
  );
  return fromConfig.length > 0 ? fromConfig : DEFAULT_REGLAS_CLASIFICACION;
}

export async function saveReglasClasificacion(reglas: ReglaClasificacion[]): Promise<void> {
  await saveConfigValue("reglas_clasificacion", reglas);
}
