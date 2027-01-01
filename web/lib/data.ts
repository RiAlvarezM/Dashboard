/**
 * data.ts — Firebase Firestore data access layer
 * Adaptado 100% al esquema real en producción de networth-algam-dev (Patrimonio Alvarez Gamboa):
 *
 * Colecciones existentes (compatibilidad total):
 * - accounts/{docId}               { name, amount, category, type, active, goal? }
 * - networthHistory/{YYYY-MM-DD}   { date, ahorro, inversion, jubilacion, deuda, prestamo }
 * - properties/{docId}             { name, value, appraisalDate }
 * - vehicles/{docId}               { name, originalValue, purchaseYear, depreciationRate? }
 * - loanDetails/{loanId}           + subcolección schedule/{n}
 * - loyaltyPrograms/{id}           { name, equivalenceUSD, group, color, balance }
 * - users/{uid}                    { approved, email, fullName, rol?, alias?, permisos? }
 * - transactions/{docId}           (preservada sin modificar)
 *
 * Colecciones adicionales del Dashboard:
 * - transacciones_meses/{YYYY-MM}  buckets mensuales (102 docs para 25,000+ filas del CSV)
 * - puntosHistory/{YYYY-MM-DD}     histórico de puntos
 * - flows/{id}                     flujo anual proyectado
 * - config/{key}                   perfil, presupuesto, tarjetas, reglas_clasificacion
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
  Categoria,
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
  Prestamo,
  PrestamosData,
  AmortizacionRecord,
  Transaccion,
  ReglaClasificacion,
} from "@/types";

function slugId(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || `doc-${Date.now()}`;
}

export async function getAuthHeaders(): Promise<Record<string, string>> {
  const token = await getIdToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// ─── Mapeo de categorías entre Firestore `accounts` y Dashboard ──────────────

function mapAccountCategoryToDashboard(type?: string, category?: string): Categoria {
  const c = (category || "").toLowerCase();
  const t = (type || "").toLowerCase();
  if (c === "liquidez" || c === "ahorro") return "Ahorro";
  if (c === "inversiones" || c === "inversion") return "Inversion";
  if (c === "jubilacion") return "Jubilacion";
  if (c === "consumo" || c === "deuda") return "Deuda";
  if (c === "prestamos" || c === "prestamo") return "Prestamo";
  return t === "pasivo" ? "Deuda" : "Ahorro";
}

function mapDashboardCategoryToFirestore(cat: Categoria): { type: "activo" | "pasivo"; category: string } {
  switch (cat) {
    case "Ahorro":
      return { type: "activo", category: "liquidez" };
    case "Inversion":
      return { type: "activo", category: "inversiones" };
    case "Jubilacion":
      return { type: "activo", category: "jubilacion" };
    case "Deuda":
      return { type: "pasivo", category: "consumo" };
    case "Prestamo":
      return { type: "pasivo", category: "prestamos" };
  }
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

// ─── Cuentas (colección real: `accounts`) ────────────────────────────────────

export async function getCuentas(): Promise<Cuenta[]> {
  const snap = await getDocs(collection(db, "accounts"));
  return snap.docs
    .map((d) => {
      const r = d.data();
      return {
        Categoria: mapAccountCategoryToDashboard(r.type, r.category),
        Nombre_Cuenta: String(r.name ?? r.Nombre_Cuenta ?? ""),
        Monto_Objetivo: Number(r.goal ?? r.Monto_Objetivo) || 0,
        Incluir: r.active !== undefined ? Boolean(r.active) : Boolean(r.Incluir ?? true),
        Ultimo_Valor: Number(r.amount ?? r.Ultimo_Valor) || 0,
      };
    })
    .filter((c) => c.Nombre_Cuenta.length > 0)
    .sort((a, b) => a.Categoria.localeCompare(b.Categoria) || a.Nombre_Cuenta.localeCompare(b.Nombre_Cuenta));
}

export async function saveCuentas(cuentas: Cuenta[]): Promise<void> {
  const existingSnap = await getDocs(collection(db, "accounts"));
  const existingIdByName = new Map<string, string>();
  for (const d of existingSnap.docs) {
    const n = String(d.data()?.name ?? "").trim();
    if (n) existingIdByName.set(n, d.id);
  }

  const keepIds = new Set<string>();
  const batch = writeBatch(db);

  for (const c of cuentas) {
    const name = c.Nombre_Cuenta.trim();
    if (!name) continue;
    const docId = existingIdByName.get(name) || `acc-${slugId(name)}`;
    keepIds.add(docId);
    const { type, category } = mapDashboardCategoryToFirestore(c.Categoria);
    batch.set(
      doc(db, "accounts", docId),
      {
        name,
        amount: Number(c.Ultimo_Valor) || 0,
        category,
        type,
        active: Boolean(c.Incluir),
        ...(c.Monto_Objetivo ? { goal: Number(c.Monto_Objetivo) } : {}),
      },
      { merge: true }
    );
  }

  for (const d of existingSnap.docs) {
    if (!keepIds.has(d.id)) {
      batch.delete(d.ref);
    }
  }
  await batch.commit();
}

// ─── Net Worth (colección real: `networthHistory`) ───────────────────────────

export async function getNetWorthDB(): Promise<NetWorthRecord[]> {
  const [snap, propiedades, vehiculos] = await Promise.all([
    getDocs(collection(db, "networthHistory")),
    getPropiedades(),
    getVehiculos(),
  ]);

  return snap.docs
    .map((d) => {
      const r = d.data();
      const fechaStr = String(r.date ?? r.Fecha ?? d.id);
      const recordYear = parseInt(fechaStr.slice(0, 4), 10) || new Date().getFullYear();
      const propiedadesVal = calcularPropiedades(propiedades, fechaStr);
      const automovilesVal = calcularAutomovilesFromList(vehiculos, recordYear);
      const ahorro = Number(r.ahorro ?? r.Ahorro) || 0;
      const inversion = Number(r.inversion ?? r.Inversion) || 0;
      const jubilacion = Number(r.jubilacion ?? r.Jubilacion) || 0;
      const deuda = Number(r.deuda ?? r.Deuda) || 0;
      const prestamo = Number(r.prestamo ?? r.Prestamo) || 0;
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
  await setDoc(doc(db, "networthHistory", record.Fecha), {
    date: record.Fecha,
    ahorro: Number(record.Ahorro) || 0,
    inversion: Number(record.Inversion) || 0,
    jubilacion: Number(record.Jubilacion) || 0,
    deuda: Number(record.Deuda) || 0,
    prestamo: Number(record.Prestamo) || 0,
  });
}

export async function deleteNetWorthRecord(fecha: string): Promise<void> {
  await deleteDoc(doc(db, "networthHistory", fecha));
}

// ─── Propiedades (colección real: `properties`) ─────────────────────────────

export async function getPropiedades(): Promise<Propiedad[]> {
  const snap = await getDocs(collection(db, "properties"));
  return snap.docs
    .map((d) => {
      const r = d.data();
      return {
        Propiedad: String(r.name ?? r.Propiedad ?? ""),
        Valor_Avaluo: Number(r.value ?? r.Valor_Avaluo) || 0,
        Fecha_Avaluo: String(r.appraisalDate ?? r.Fecha_Avaluo ?? ""),
      };
    })
    .filter((p) => p.Propiedad.length > 0)
    .sort((a, b) => a.Propiedad.localeCompare(b.Propiedad));
}

export async function savePropiedades(propiedades: Propiedad[]): Promise<void> {
  const existingSnap = await getDocs(collection(db, "properties"));
  const existingByName = new Map<string, string>();
  for (const d of existingSnap.docs) {
    const n = String(d.data()?.name ?? "").trim();
    if (n) existingByName.set(n, d.id);
  }

  const keepIds = new Set<string>();
  const batch = writeBatch(db);

  for (const p of propiedades) {
    const name = p.Propiedad.trim();
    if (!name) continue;
    const docId = existingByName.get(name) || slugId(name);
    keepIds.add(docId);
    batch.set(
      doc(db, "properties", docId),
      {
        name,
        value: Number(p.Valor_Avaluo) || 0,
        appraisalDate: p.Fecha_Avaluo || new Date().toISOString().split("T")[0],
      },
      { merge: true }
    );
  }

  for (const d of existingSnap.docs) {
    if (!keepIds.has(d.id)) {
      batch.delete(d.ref);
    }
  }
  await batch.commit();
}

// ─── Vehículos (colección real: `vehicles`) ─────────────────────────────────

export async function getVehiculos(): Promise<Vehiculo[]> {
  const snap = await getDocs(collection(db, "vehicles"));
  if (snap.empty) {
    return [
      { id: "v1", nombre: "Honda Civic", valor_original: 30000, anio_compra: 2018 },
      { id: "v2", nombre: "Honda CRV", valor_original: 17500, anio_compra: 2013 },
    ];
  }
  return snap.docs.map((d) => {
    const r = d.data();
    return {
      id: d.id,
      nombre: String(r.name ?? r.nombre ?? ""),
      valor_original: Number(r.originalValue ?? r.valor_original) || 0,
      anio_compra: Number(r.purchaseYear ?? r.anio_compra) || new Date().getFullYear(),
      ...(r.depreciationRate !== undefined
        ? { tasa_depreciacion: Number(r.depreciationRate) }
        : r.tasa_depreciacion !== undefined
        ? { tasa_depreciacion: Number(r.tasa_depreciacion) }
        : {}),
    };
  });
}

export async function saveVehiculos(data: Vehiculo[]): Promise<void> {
  const existingSnap = await getDocs(collection(db, "vehicles"));
  const keepIds = new Set<string>();
  const batch = writeBatch(db);

  for (const v of data) {
    const docId = v.id || `v-${slugId(v.nombre)}`;
    keepIds.add(docId);
    batch.set(
      doc(db, "vehicles", docId),
      {
        name: v.nombre.trim(),
        originalValue: Number(v.valor_original) || 0,
        purchaseYear: Number(v.anio_compra) || new Date().getFullYear(),
        ...(v.tasa_depreciacion !== undefined ? { depreciationRate: Number(v.tasa_depreciacion) } : {}),
      },
      { merge: true }
    );
  }

  for (const d of existingSnap.docs) {
    if (!keepIds.has(d.id)) {
      batch.delete(d.ref);
    }
  }
  await batch.commit();
}

// ─── Puntos & Programas de Lealtad (colección real: `loyaltyPrograms` + `puntosHistory`) ─

const DEFAULT_GRUPOS = [
  { nombre: "Tarjetas", sub_label: "puntos acumulados" },
  { nombre: "Millas", color_stat: "text-amber-400", sub_label: "ConnectMiles" },
  { nombre: "Hoteles", color_stat: "text-pink-400", sub_label: "puntos hotel" },
  { nombre: "Otros", sub_label: "otros programas" },
];

export async function getPuntosConfig(): Promise<PuntosData> {
  const snap = await getDocs(collection(db, "loyaltyPrograms"));
  const categorias: PuntoConfig[] = snap.docs.map((d) => {
    const r = d.data();
    return {
      id: d.id,
      nombre: String(r.name ?? d.id),
      color: String(r.color ?? "#94a3b8"),
      equivalencia_dolar: Number(r.equivalenceUSD) || 0,
      grupo: String(r.group ?? "Otros"),
    };
  });

  // Agregar grupos dinámicos si hubiera alguno fuera de los 4 por defecto
  const knownGroups = new Set(DEFAULT_GRUPOS.map((g) => g.nombre));
  const extraGroups = Array.from(new Set(categorias.map((c) => c.grupo)))
    .filter((g) => !knownGroups.has(g))
    .map((nombre) => ({ nombre, sub_label: "" }));

  return {
    categorias,
    grupos: [...DEFAULT_GRUPOS, ...extraGroups],
  };
}

export async function savePuntosConfig(data: PuntosData): Promise<void> {
  const existingSnap = await getDocs(collection(db, "loyaltyPrograms"));
  const keepIds = new Set<string>();
  const batch = writeBatch(db);

  for (const c of data.categorias) {
    const docId = c.id.trim() || slugId(c.nombre);
    keepIds.add(docId);
    batch.set(
      doc(db, "loyaltyPrograms", docId),
      {
        name: c.nombre.trim(),
        color: c.color || "#94a3b8",
        equivalenceUSD: Number(c.equivalencia_dolar) || 0,
        group: c.grupo || "Otros",
      },
      { merge: true }
    );
  }

  for (const d of existingSnap.docs) {
    if (!keepIds.has(d.id)) {
      batch.delete(d.ref);
    }
  }
  await batch.commit();
}

export async function getPuntos(): Promise<PuntosRecord[]> {
  const [histSnap, progSnap] = await Promise.all([
    getDocs(collection(db, "puntosHistory")),
    getDocs(collection(db, "loyaltyPrograms")),
  ]);

  const records = histSnap.docs
    .map((d) => {
      const r = d.data();
      const rec: PuntosRecord = { Fecha: String(r.Fecha ?? d.id) };
      for (const [k, v] of Object.entries(r)) {
        if (k === "Fecha" || k === "updated_at") continue;
        rec[k] = Number(v) || 0;
      }
      return rec;
    })
    .sort((a, b) => a.Fecha.localeCompare(b.Fecha));

  // Si aún no hay histórico en puntosHistory pero sí saldos en loyaltyPrograms, generar punto actual
  if (records.length === 0 && !progSnap.empty) {
    const today = new Date().toISOString().split("T")[0];
    const rec: PuntosRecord = { Fecha: today };
    for (const d of progSnap.docs) {
      rec[d.id] = Number(d.data()?.balance) || 0;
    }
    return [rec];
  }

  return records;
}

export async function appendPuntosRecord(record: PuntosRecord): Promise<void> {
  const { Fecha, ...cats } = record;
  const batch = writeBatch(db);
  batch.set(doc(db, "puntosHistory", Fecha), {
    Fecha,
    ...cats,
    updated_at: new Date().toISOString(),
  });
  // También actualizar balance actual en loyaltyPrograms
  for (const [id, val] of Object.entries(cats)) {
    batch.set(
      doc(db, "loyaltyPrograms", id),
      { balance: Number(val) || 0 },
      { merge: true }
    );
  }
  await batch.commit();
}

// ─── Préstamos (colección real: `loanDetails` + subcolección `schedule`) ────

export async function getPrestamos(): Promise<PrestamosData> {
  const loansSnap = await getDocs(collection(db, "loanDetails"));
  const prestamos: Prestamo[] = [];

  for (const loanDoc of loansSnap.docs) {
    const meta = loanDoc.data();
    const schedSnap = await getDocs(collection(db, "loanDetails", loanDoc.id, "schedule"));

    const rawRows = schedSnap.docs
      .map((sd) => {
        const s = sd.data();
        return {
          n: Number(s.n ?? sd.id) || 0,
          date: String(s.date ?? ""),
          mesLabel: String(s.mesLabel ?? ""),
          total: Number(s.total) || 0,
          principal: Number(s.principal) || 0,
          extra: Number(s.extra) || 0,
          interest: Number(s.interest) || 0,
          maintenance: Number(s.maintenance) || 0,
          feci: Number(s.feci) || 0,
          expenses: Number(s.expenses) || 0,
          rent: Number(s.rent) || 0,
          balance: Number(s.balance) || 0,
          theoreticalBalance: Number(s.theoreticalBalance) || 0,
          theoreticalRate: Number(s.theoreticalRate) || 0,
          note: String(s.note ?? ""),
        };
      })
      .sort((a, b) => a.n - b.n);

    let capitalAcum = 0;
    let interesAcum = 0;
    let pagadoTotal = 0;

    const amortizacion: AmortizacionRecord[] = rawRows.map((r) => {
      capitalAcum += r.principal + r.extra;
      interesAcum += r.interest;
      pagadoTotal += r.total;
      return {
        ano: Math.ceil(r.n / 12) || 1,
        mes: r.mesLabel || r.date,
        pago_num: r.n,
        neto: Math.round((r.total - r.expenses) * 100) / 100,
        total: r.total,
        capital: r.principal,
        extra: r.extra,
        interes: r.interest,
        mantenimiento: r.maintenance,
        feci: r.feci,
        gastos: r.expenses,
        alquiler: r.rent,
        balance: r.balance,
        balance_teorico: r.theoreticalBalance,
        capital_acum: Math.round(capitalAcum * 100) / 100,
        interes_acum: Math.round(interesAcum * 100) / 100,
        pagado_total: Math.round(pagadoTotal * 100) / 100,
        porcentaje: r.theoreticalRate,
        notas: r.note,
      };
    });

    prestamos.push({
      id: loanDoc.id,
      nombre: String(meta.name ?? loanDoc.id),
      tipo: String(meta.type ?? "hipoteca"),
      amortizacion,
    });
  }

  return { prestamos };
}

export async function savePrestamos(data: PrestamosData): Promise<void> {
  const existingLoans = await getDocs(collection(db, "loanDetails"));
  const keepIds = new Set(data.prestamos.map((p) => p.id));

  for (const p of data.prestamos) {
    const loanRef = doc(db, "loanDetails", p.id);
    const totalExtra = p.amortizacion.reduce((s, r) => s + (r.extra || 0), 0);
    const latestBal = p.amortizacion.length > 0 ? p.amortizacion[p.amortizacion.length - 1].balance : 0;

    await setDoc(
      loanRef,
      {
        loanId: p.id,
        name: p.nombre,
        type: p.tipo || "hipoteca",
        totalPayments: p.amortizacion.length,
        totalExtra: Math.round(totalExtra * 100) / 100,
        latestBalance: latestBal,
        updatedAt: new Date(),
      },
      { merge: true }
    );

    // Escribir schedule en batches de 400
    for (let i = 0; i < p.amortizacion.length; i += 400) {
      const slice = p.amortizacion.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const r of slice) {
        batch.set(
          doc(db, "loanDetails", p.id, "schedule", String(r.pago_num)),
          {
            n: r.pago_num,
            mesLabel: r.mes,
            total: r.total,
            principal: r.capital,
            extra: r.extra,
            interest: r.interes,
            maintenance: r.mantenimiento,
            feci: r.feci,
            expenses: r.gastos,
            rent: r.alquiler,
            balance: r.balance,
            theoreticalBalance: r.balance_teorico,
            theoreticalRate: r.porcentaje,
            note: r.notas || "",
          },
          { merge: true }
        );
      }
      await batch.commit();
    }
  }

  for (const d of existingLoans.docs) {
    if (!keepIds.has(d.id)) {
      await deleteDoc(d.ref);
    }
  }
}

// ─── Budget / Presupuesto (`config/presupuesto`) ────────────────────────────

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

// ─── Flows / Flujo Anual (`flows`) ──────────────────────────────────────────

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
  const existingSnap = await getDocs(collection(db, "flows"));
  const keepIds = new Set<string>();
  const batch = writeBatch(db);

  for (let i = 0; i < flows.length; i++) {
    const f = flows[i];
    const id = f.id || `flow-${Date.now()}-${i}`;
    keepIds.add(id);
    batch.set(doc(db, "flows", id), {
      id,
      kind: f.kind,
      name: f.name.trim(),
      amount: Number(f.amount) || 0,
      frequency: f.frequency,
      start_date: f.start_date,
      end_date: f.end_date || null,
      day_of_month: f.day_of_month ?? null,
      notes: f.notes || null,
      updated_at: new Date().toISOString(),
    });
  }

  for (const d of existingSnap.docs) {
    if (!keepIds.has(d.id)) batch.delete(d.ref);
  }
  await batch.commit();
}

// ─── Perfil (`config/perfil`) ───────────────────────────────────────────────

export const DEFAULT_PERFIL: PerfilConfig = {
  nombre: "Ricardo Alvarez",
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

// ─── Tarjetas (`config/tarjetas`) ───────────────────────────────────────────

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

// ─── Transacciones Día a Día (`transacciones_meses/{YYYY-MM}`) ──────────────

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

  const incomingByMonth = new Map<string, Transaccion[]>();
  for (const r of rows) {
    const month = r.fecha.slice(0, 7);
    const list = incomingByMonth.get(month) || [];
    list.push(sanitizeTx(r));
    incomingByMonth.set(month, list);
  }

  const months = Array.from(incomingByMonth.keys());
  const now = new Date().toISOString();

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

// ─── Reglas de Clasificación (`config/reglas_clasificacion`) ────────────────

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
