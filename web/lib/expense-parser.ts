import type {
  Transaccion,
  ReglaClasificacion,
  BudgetSummaryRow,
  TipoReal,
} from "@/types";

export const DEFAULT_REGLAS_CLASIFICACION: ReglaClasificacion[] = [
  {
    id: "rule-cat-inversion",
    nombre: "Categoría Inversión → Inversión",
    campo: "categoria",
    operador: "equals",
    patron: "Inversion",
    tipo_destino: "inversion",
    activa: true,
    prioridad: 1,
  },
  {
    id: "rule-cat-inversiones",
    nombre: "Categoría Inversiones → Inversión",
    campo: "categoria",
    operador: "contains",
    patron: "inversi",
    tipo_destino: "inversion",
    activa: true,
    prioridad: 2,
  },
  {
    id: "rule-sub-profuturo",
    nombre: "Profuturo → Inversión",
    campo: "subcategoria",
    operador: "contains",
    patron: "profuturo",
    tipo_destino: "inversion",
    activa: true,
    prioridad: 5,
  },
  {
    id: "rule-sub-edioacc",
    nombre: "Jubilación / Aportes EDIOACC → Inversión",
    campo: "subcategoria",
    operador: "contains",
    patron: "edioacc",
    tipo_destino: "inversion",
    activa: true,
    prioridad: 6,
  },
  {
    id: "rule-sub-objetivo-bac",
    nombre: "Objetivo BAC → Inversión",
    campo: "subcategoria",
    operador: "contains",
    patron: "objetivo bac",
    tipo_destino: "inversion",
    activa: true,
    prioridad: 7,
  },
  {
    id: "rule-sub-ahorro-copa",
    nombre: "Ahorro Copa → Inversión",
    campo: "subcategoria",
    operador: "contains",
    patron: "ahorro copa",
    tipo_destino: "inversion",
    activa: true,
    prioridad: 8,
  },
  {
    id: "rule-sub-siacap",
    nombre: "SIACAP → Inversión",
    campo: "subcategoria",
    operador: "contains",
    patron: "siacap",
    tipo_destino: "inversion",
    activa: true,
    prioridad: 9,
  },
];

// ─── RFC-4180 CSV line parser ────────────────────────────────────────────────

function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        result.push(current);
        current = "";
      } else {
        current += ch;
      }
    }
  }
  result.push(current);
  return result.map((s) => s.trim());
}

function parseAmount(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[^-0-9.]/g, "");
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : 0;
}

function normalizeStr(s: string | undefined): string {
  return (s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function hashString(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// ─── Clasificación automática por reglas ─────────────────────────────────────

export function clasificarTransaccion(
  tx: Pick<Transaccion, "tipo_origen" | "categoria" | "subcategoria" | "cuenta" | "notas" | "beneficiario">,
  reglas: ReglaClasificacion[]
): TipoReal {
  if (tx.tipo_origen === "ingreso") return "ingreso";
  if (tx.tipo_origen === "transferencia") return "transferencia";

  const activeRules = [...reglas]
    .filter((r) => r.activa && r.patron.trim().length > 0)
    .sort((a, b) => a.prioridad - b.prioridad);

  for (const rule of activeRules) {
    const fieldVal = normalizeStr(tx[rule.campo]);
    const pattern = normalizeStr(rule.patron);
    if (!fieldVal || !pattern) continue;

    if (rule.operador === "equals" && fieldVal === pattern) {
      return rule.tipo_destino;
    }
    if (rule.operador === "contains" && fieldVal.includes(pattern)) {
      return rule.tipo_destino;
    }
  }

  return "gasto";
}

export function reaplicarReglas(
  transacciones: Transaccion[],
  reglas: ReglaClasificacion[],
  overwriteManual = false
): { updated: Transaccion[]; changedCount: number } {
  let changedCount = 0;
  const updated = transacciones.map((tx) => {
    if (tx.clasificacion_manual && !overwriteManual) return tx;
    const nuevoTipo = clasificarTransaccion(tx, reglas);
    if (nuevoTipo !== tx.tipo_real) {
      changedCount++;
      return { ...tx, tipo_real: nuevoTipo, clasificacion_manual: false };
    }
    return tx;
  });
  return { updated, changedCount };
}

// ─── Parser Multi-Sección del CSV del App de Gastos ──────────────────────────

export interface ParsedExpenseExport {
  transacciones: Transaccion[];
  budgetRows: BudgetSummaryRow[];
  stats: {
    gastosReales: number;
    inversiones: number;
    ingresos: number;
    transferencias: number;
    budgetCount: number;
    montoGastosReales: number;
    montoInversiones: number;
    montoIngresos: number;
    montoTransferencias: number;
    fechaMin: string;
    fechaMax: string;
  };
}

type SectionKind = "gastos" | "ingresos" | "budget" | "transferencias" | null;

function detectHeader(cols: string[]): SectionKind {
  const norm = cols.map(normalizeStr);
  const joined = norm.join("|");
  if (norm[0] === "fecha" && joined.includes("total gasto")) return "gastos";
  if (norm[0] === "fecha" && joined.includes("total ingreso")) return "ingresos";
  if (norm[0] === "categoria" && joined.includes("cantidad del budget")) return "budget";
  if (norm[0] === "fecha" && norm[1] === "desde" && norm[2] === "a") return "transferencias";
  return null;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function parseExpenseAppCSV(
  csvText: string,
  reglas: ReglaClasificacion[] = DEFAULT_REGLAS_CLASIFICACION
): ParsedExpenseExport {
  const lines = csvText.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  let section: SectionKind = null;
  const transacciones: Transaccion[] = [];
  const budgetRows: BudgetSummaryRow[] = [];
  const occurrenceCounter = new Map<string, number>();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const cols = parseCSVLine(line);
    const maybeHeader = detectHeader(cols);
    if (maybeHeader) {
      section = maybeHeader;
      continue;
    }

    if (!section) continue;

    if (section === "gastos") {
      // Fecha,Categoría,SubCategoría,Total Gasto,Cuenta,Beneficiario,Notas,Device
      const fecha = cols[0];
      if (!ISO_DATE_RE.test(fecha)) continue;
      const categoria = cols[1] || "Sin categoría";
      const subcategoria = cols[2] || "";
      const monto = parseAmount(cols[3]);
      const cuenta = cols[4] || "";
      const beneficiario = cols[5] || "";
      const notas = cols[6] || "";
      const device = cols[7] || "";

      const baseSig = `g|${fecha}|${categoria}|${subcategoria}|${monto.toFixed(2)}|${cuenta}|${beneficiario}|${notas}`;
      const occ = (occurrenceCounter.get(baseSig) ?? 0) + 1;
      occurrenceCounter.set(baseSig, occ);
      const id = `tx-${hashString(`${baseSig}#${occ}`)}`;

      const tipo_real = clasificarTransaccion(
        { tipo_origen: "gasto", categoria, subcategoria, cuenta, beneficiario, notas },
        reglas
      );

      transacciones.push({
        id,
        fecha,
        tipo_origen: "gasto",
        tipo_real,
        categoria,
        subcategoria,
        monto,
        cuenta,
        beneficiario,
        notas,
        device,
        clasificacion_manual: false,
      });
    } else if (section === "ingresos") {
      // Fecha,Descripción,Total Ingreso,Cuenta,Notas,Device
      const fecha = cols[0];
      if (!ISO_DATE_RE.test(fecha)) continue;
      const descripcion = cols[1] || "Ingreso";
      const monto = parseAmount(cols[2]);
      const cuenta = cols[3] || "";
      const notas = cols[4] || "";
      const device = cols[5] || "";

      const baseSig = `i|${fecha}|${descripcion}|${monto.toFixed(2)}|${cuenta}|${notas}`;
      const occ = (occurrenceCounter.get(baseSig) ?? 0) + 1;
      occurrenceCounter.set(baseSig, occ);
      const id = `tx-${hashString(`${baseSig}#${occ}`)}`;

      transacciones.push({
        id,
        fecha,
        tipo_origen: "ingreso",
        tipo_real: "ingreso",
        categoria: descripcion,
        subcategoria: "",
        monto,
        cuenta,
        notas,
        device,
        clasificacion_manual: false,
      });
    } else if (section === "transferencias") {
      // Fecha,Desde,A,Cantidad,Notas,Device
      const fecha = cols[0];
      if (!ISO_DATE_RE.test(fecha)) continue;
      const desde = cols[1] || "";
      const hacia = cols[2] || "";
      const monto = parseAmount(cols[3]);
      const notas = cols[4] || "";
      const device = cols[5] || "";

      const baseSig = `t|${fecha}|${desde}|${hacia}|${monto.toFixed(2)}|${notas}`;
      const occ = (occurrenceCounter.get(baseSig) ?? 0) + 1;
      occurrenceCounter.set(baseSig, occ);
      const id = `tx-${hashString(`${baseSig}#${occ}`)}`;

      transacciones.push({
        id,
        fecha,
        tipo_origen: "transferencia",
        tipo_real: "transferencia",
        categoria: "Transferencia",
        subcategoria: `${desde} → ${hacia}`,
        monto,
        cuenta: desde,
        cuenta_destino: hacia,
        notas,
        device,
        clasificacion_manual: false,
      });
    } else if (section === "budget") {
      // Categoría,SubCategoría,Cantidad del Budget,Total Gasto,Saldo
      const categoria = cols[0] || "";
      const subcategoria = cols[1] || "";
      if (!categoria || !subcategoria) continue;
      budgetRows.push({
        categoria,
        subcategoria,
        budget: parseAmount(cols[2]),
        real: parseAmount(cols[3]),
        saldo: parseAmount(cols[4]),
      });
    }
  }

  let gastosReales = 0;
  let inversiones = 0;
  let ingresos = 0;
  let transferencias = 0;
  let montoGastosReales = 0;
  let montoInversiones = 0;
  let montoIngresos = 0;
  let montoTransferencias = 0;
  let fechaMin = "";
  let fechaMax = "";

  for (const t of transacciones) {
    if (!fechaMin || t.fecha < fechaMin) fechaMin = t.fecha;
    if (!fechaMax || t.fecha > fechaMax) fechaMax = t.fecha;
    if (t.tipo_real === "gasto") {
      gastosReales++;
      montoGastosReales += t.monto;
    } else if (t.tipo_real === "inversion") {
      inversiones++;
      montoInversiones += t.monto;
    } else if (t.tipo_real === "ingreso") {
      ingresos++;
      montoIngresos += t.monto;
    } else if (t.tipo_real === "transferencia") {
      transferencias++;
      montoTransferencias += t.monto;
    }
  }

  return {
    transacciones,
    budgetRows,
    stats: {
      gastosReales,
      inversiones,
      ingresos,
      transferencias,
      budgetCount: budgetRows.length,
      montoGastosReales: Math.round(montoGastosReales * 100) / 100,
      montoInversiones: Math.round(montoInversiones * 100) / 100,
      montoIngresos: Math.round(montoIngresos * 100) / 100,
      montoTransferencias: Math.round(montoTransferencias * 100) / 100,
      fechaMin,
      fechaMax,
    },
  };
}

// ─── Cálculo del Flujo de Caja Real ──────────────────────────────────────────

export interface RealCashFlowSummary {
  ingresos: number;
  gastosReales: number;
  gastosSinImpuestos: number;
  impuestos: number;
  inversiones: number;
  transferencias: number;
  gastosBrutosApp: number; // Lo que mostraba el app mezclando inversiones
  excedenteOperativo: number; // Ingresos - Gastos Reales
  tasaAhorroReal: number; // (Excedente Operativo / Ingresos) * 100
  flujoCajaNeto: number; // Ingresos - Gastos Reales - Inversiones
  tasaInversion: number; // (Inversiones / Ingresos) * 100
  porCategoriaGasto: { name: string; value: number; count: number }[];
  porSubcategoriaInversion: { name: string; value: number; count: number }[];
  porMes: {
    month: string;
    Ingresos: number;
    "Gastos Reales": number;
    Inversiones: number;
    "Excedente Real": number;
    "Caja Libre": number;
  }[];
}

export function calcularFlujoCajaReal(
  transacciones: Transaccion[],
  options?: { excluirImpuestos?: boolean }
): RealCashFlowSummary {
  const excluirImpuestos = options?.excluirImpuestos ?? false;

  let ingresos = 0;
  let gastosSinImpuestos = 0;
  let impuestos = 0;
  let inversiones = 0;
  let transferencias = 0;

  const gastoCatMap = new Map<string, { value: number; count: number }>();
  const invSubMap = new Map<string, { value: number; count: number }>();
  const monthMap = new Map<
    string,
    { ingresos: number; gastos: number; inversiones: number }
  >();

  for (const t of transacciones) {
    const ym = t.fecha.slice(0, 7);
    if (!monthMap.has(ym)) {
      monthMap.set(ym, { ingresos: 0, gastos: 0, inversiones: 0 });
    }
    const mEntry = monthMap.get(ym)!;

    if (t.tipo_real === "ingreso") {
      ingresos += t.monto;
      mEntry.ingresos += t.monto;
    } else if (t.tipo_real === "inversion") {
      inversiones += t.monto;
      mEntry.inversiones += t.monto;
      const key = t.subcategoria || t.categoria || "Inversión";
      const prev = invSubMap.get(key) || { value: 0, count: 0 };
      invSubMap.set(key, { value: prev.value + t.monto, count: prev.count + 1 });
    } else if (t.tipo_real === "transferencia") {
      transferencias += t.monto;
    } else {
      // gasto real
      const isTax = normalizeStr(t.categoria) === "impuestos";
      if (isTax) {
        impuestos += t.monto;
      } else {
        gastosSinImpuestos += t.monto;
      }
      if (!excluirImpuestos || !isTax) {
        mEntry.gastos += t.monto;
        const key = t.categoria || "Otros";
        const prev = gastoCatMap.get(key) || { value: 0, count: 0 };
        gastoCatMap.set(key, { value: prev.value + t.monto, count: prev.count + 1 });
      }
    }
  }

  const gastosReales = excluirImpuestos ? gastosSinImpuestos : gastosSinImpuestos + impuestos;
  const gastosBrutosApp = gastosReales + inversiones;
  const excedenteOperativo = ingresos - gastosReales;
  const flujoCajaNeto = ingresos - gastosReales - inversiones;
  const tasaAhorroReal = ingresos > 0 ? (excedenteOperativo / ingresos) * 100 : 0;
  const tasaInversion = ingresos > 0 ? (inversiones / ingresos) * 100 : 0;

  const round2 = (n: number) => Math.round(n * 100) / 100;

  const porCategoriaGasto = Array.from(gastoCatMap.entries())
    .map(([name, d]) => ({ name, value: round2(d.value), count: d.count }))
    .sort((a, b) => b.value - a.value);

  const porSubcategoriaInversion = Array.from(invSubMap.entries())
    .map(([name, d]) => ({ name, value: round2(d.value), count: d.count }))
    .sort((a, b) => b.value - a.value);

  const porMes = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, d]) => ({
      month,
      Ingresos: round2(d.ingresos),
      "Gastos Reales": round2(d.gastos),
      Inversiones: round2(d.inversiones),
      "Excedente Real": round2(d.ingresos - d.gastos),
      "Caja Libre": round2(d.ingresos - d.gastos - d.inversiones),
    }));

  return {
    ingresos: round2(ingresos),
    gastosReales: round2(gastosReales),
    gastosSinImpuestos: round2(gastosSinImpuestos),
    impuestos: round2(impuestos),
    inversiones: round2(inversiones),
    transferencias: round2(transferencias),
    gastosBrutosApp: round2(gastosBrutosApp),
    excedenteOperativo: round2(excedenteOperativo),
    tasaAhorroReal: round2(tasaAhorroReal),
    flujoCajaNeto: round2(flujoCajaNeto),
    tasaInversion: round2(tasaInversion),
    porCategoriaGasto,
    porSubcategoriaInversion,
    porMes,
  };
}

// ─── Motor de Conciliación contra Movimientos Existentes ─────────────────────

export type ConflictResolution = "skip" | "replace" | "insert";

export interface ReconciliationConflict {
  key: string;
  incoming: Transaccion;
  existing: Transaccion;
  razon: string;
}

export interface ReconciliationResult {
  nuevos: Transaccion[];
  exactos: { incoming: Transaccion; existing: Transaccion }[];
  conflictos: ReconciliationConflict[];
  resumenNuevos: {
    ingresos: number;
    gastosReales: number;
    inversiones: number;
    transferencias: number;
    montoIngresos: number;
    montoGastosReales: number;
    montoInversiones: number;
  };
}

export function conciliarImportacion(
  incomingRows: Transaccion[],
  existingRows: Transaccion[]
): ReconciliationResult {
  const existingById = new Map<string, Transaccion>();
  for (const e of existingRows) {
    existingById.set(e.id, e);
  }

  const exactos: { incoming: Transaccion; existing: Transaccion }[] = [];
  const unmatchedIncoming: Transaccion[] = [];
  const matchedExistingIds = new Set<string>();

  // Paso 1: Coincidencias exactas por ID determinístico (misma fecha, cat, subcat, monto, cuenta, notas)
  for (const inc of incomingRows) {
    const exact = existingById.get(inc.id);
    if (exact) {
      exactos.push({ incoming: inc, existing: exact });
      matchedExistingIds.add(exact.id);
    } else {
      unmatchedIncoming.push(inc);
    }
  }

  // Paso 2: Detectar posibles conflictos / duplicados por misma fecha + mismo monto + mismo tipo_origen
  // (ej. gasto ingresado manualmente en Dashboard o editado en el app externa)
  const poolByDateAmount = new Map<string, Transaccion[]>();
  for (const ex of existingRows) {
    if (matchedExistingIds.has(ex.id)) continue;
    const key = `${ex.fecha}|${ex.tipo_origen}|${ex.monto.toFixed(2)}`;
    const list = poolByDateAmount.get(key) || [];
    list.push(ex);
    poolByDateAmount.set(key, list);
  }

  const nuevos: Transaccion[] = [];
  const conflictos: ReconciliationConflict[] = [];

  for (const inc of unmatchedIncoming) {
    const key = `${inc.fecha}|${inc.tipo_origen}|${inc.monto.toFixed(2)}`;
    const candidates = poolByDateAmount.get(key);

    if (candidates && candidates.length > 0) {
      const existing = candidates.shift()!;
      const diffs: string[] = [];
      if (existing.categoria !== inc.categoria) diffs.push("categoría");
      if (existing.subcategoria !== inc.subcategoria) diffs.push("subcategoría");
      if (existing.cuenta !== inc.cuenta) diffs.push("cuenta");
      if ((existing.notas || "") !== (inc.notas || "")) diffs.push("notas");
      if (existing.id.startsWith("tx-manual-")) diffs.push("registro manual previo");

      conflictos.push({
        key: `${inc.id}__${existing.id}`,
        incoming: inc,
        existing,
        razon:
          diffs.length > 0
            ? `Misma fecha y monto; difiere en: ${diffs.join(", ")}`
            : "Misma fecha y monto con ID distinto",
      });
    } else {
      nuevos.push(inc);
    }
  }

  let ingresos = 0;
  let gastosReales = 0;
  let inversiones = 0;
  let transferencias = 0;
  let montoIngresos = 0;
  let montoGastosReales = 0;
  let montoInversiones = 0;

  for (const t of nuevos) {
    if (t.tipo_real === "ingreso") {
      ingresos++;
      montoIngresos += t.monto;
    } else if (t.tipo_real === "gasto") {
      gastosReales++;
      montoGastosReales += t.monto;
    } else if (t.tipo_real === "inversion") {
      inversiones++;
      montoInversiones += t.monto;
    } else {
      transferencias++;
    }
  }

  return {
    nuevos,
    exactos,
    conflictos,
    resumenNuevos: {
      ingresos,
      gastosReales,
      inversiones,
      transferencias,
      montoIngresos: Math.round(montoIngresos * 100) / 100,
      montoGastosReales: Math.round(montoGastosReales * 100) / 100,
      montoInversiones: Math.round(montoInversiones * 100) / 100,
    },
  };
}

