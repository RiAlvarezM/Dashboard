/**
 * data.ts — Supabase data access layer
 *
 * Fuente única de verdad para lecturas y escrituras autenticadas en PostgreSQL (Supabase).
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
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
  UserProfile,
} from "@/types";

// ─── Inicializar cliente Supabase ────────────────────────────────────────────

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const supabase = createClient(
  supabaseUrl || "https://placeholder.supabase.co",
  supabaseKey || "placeholder"
);

export async function getAuthHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// ─── Cuentas ────────────────────────────────────────────────────────────────

export async function getCuentas(client: SupabaseClient = supabase): Promise<Cuenta[]> {
  const { data, error } = await client
    .from("cuentas")
    .select("categoria, nombre_cuenta, monto_objetivo, incluir, ultimo_valor")
    .order("categoria", { ascending: true })
    .order("nombre_cuenta", { ascending: true });

  if (error) throw error;
  return (data || []).map((r) => ({
    Categoria: r.categoria as Cuenta["Categoria"],
    Nombre_Cuenta: r.nombre_cuenta,
    Monto_Objetivo: Number(r.monto_objetivo) || 0,
    Incluir: Boolean(r.incluir),
    Ultimo_Valor: Number(r.ultimo_valor) || 0,
  }));
}

export async function saveCuentas(cuentas: Cuenta[], client: SupabaseClient = supabase): Promise<void> {
  const cleaned = cuentas
    .map((c) => ({
      categoria: c.Categoria,
      nombre_cuenta: c.Nombre_Cuenta.trim(),
      monto_objetivo: Number(c.Monto_Objetivo) || 0,
      incluir: Boolean(c.Incluir),
      ultimo_valor: Number(c.Ultimo_Valor) || 0,
      updated_at: new Date().toISOString(),
    }))
    .filter((c) => c.nombre_cuenta.length > 0);

  if (cleaned.length > 0) {
    const { error: upsertError } = await client
      .from("cuentas")
      .upsert(cleaned, { onConflict: "nombre_cuenta" });
    if (upsertError) throw upsertError;
  }

  // Eliminar cuentas que ya no existen en la lista guardada
  const { data: existing, error: fetchError } = await client
    .from("cuentas")
    .select("nombre_cuenta");
  if (fetchError) throw fetchError;

  const keepNames = new Set(cleaned.map((c) => c.nombre_cuenta));
  const toDelete = (existing || [])
    .map((r) => r.nombre_cuenta as string)
    .filter((name) => !keepNames.has(name));

  if (toDelete.length > 0) {
    const { error: deleteError } = await client
      .from("cuentas")
      .delete()
      .in("nombre_cuenta", toDelete);
    if (deleteError) throw deleteError;
  }
}

// ─── Net Worth ───────────────────────────────────────────────────────────────

export async function getNetWorthDB(client: SupabaseClient = supabase): Promise<NetWorthRecord[]> {
  const [{ data, error }, propiedades, vehiculos] = await Promise.all([
    client
      .from("networth")
      .select("fecha, ahorro, inversion, jubilacion, deuda, prestamo")
      .order("fecha", { ascending: true }),
    getPropiedades(client),
    getVehiculos(client),
  ]);

  if (error) throw error;

  return (data || []).map((r) => {
    const fechaStr = String(r.fecha);
    const recordYear = parseInt(fechaStr.slice(0, 4), 10) || new Date().getFullYear();
    const propiedadesVal = calcularPropiedades(propiedades, fechaStr);
    const automovilesVal = calcularAutomovilesFromList(vehiculos, recordYear);
    const ahorro = Number(r.ahorro) || 0;
    const inversion = Number(r.inversion) || 0;
    const jubilacion = Number(r.jubilacion) || 0;
    const deuda = Number(r.deuda) || 0;
    const prestamo = Number(r.prestamo) || 0;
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
  });
}

export async function appendNetWorthRecord(
  record: Pick<NetWorthRecord, "Fecha" | "Ahorro" | "Inversion" | "Jubilacion" | "Deuda" | "Prestamo">,
  client: SupabaseClient = supabase
): Promise<void> {
  const { error } = await client.from("networth").upsert(
    {
      fecha: record.Fecha,
      ahorro: Number(record.Ahorro) || 0,
      inversion: Number(record.Inversion) || 0,
      jubilacion: Number(record.Jubilacion) || 0,
      deuda: Number(record.Deuda) || 0,
      prestamo: Number(record.Prestamo) || 0,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "fecha" }
  );

  if (error) throw error;
}

export async function deleteNetWorthRecord(fecha: string, client: SupabaseClient = supabase): Promise<void> {
  const { error } = await client.from("networth").delete().eq("fecha", fecha);
  if (error) throw error;
}

// ─── Propiedades ────────────────────────────────────────────────────────────

export async function getPropiedades(client: SupabaseClient = supabase): Promise<Propiedad[]> {
  const { data, error } = await client
    .from("propiedades")
    .select("propiedad, valor_avaluo, fecha_avaluo")
    .order("propiedad", { ascending: true });

  if (error) throw error;
  return (data || []).map((r) => ({
    Propiedad: r.propiedad,
    Valor_Avaluo: Number(r.valor_avaluo) || 0,
    Fecha_Avaluo: r.fecha_avaluo,
  }));
}

export async function savePropiedades(propiedades: Propiedad[], client: SupabaseClient = supabase): Promise<void> {
  const cleaned = propiedades
    .map((p) => ({
      propiedad: p.Propiedad.trim(),
      valor_avaluo: Number(p.Valor_Avaluo) || 0,
      fecha_avaluo: p.Fecha_Avaluo || new Date().toISOString().split("T")[0],
      updated_at: new Date().toISOString(),
    }))
    .filter((p) => p.propiedad.length > 0);

  if (cleaned.length > 0) {
    const { error: upsertError } = await client
      .from("propiedades")
      .upsert(cleaned, { onConflict: "propiedad" });
    if (upsertError) throw upsertError;
  }

  const { data: existing, error: fetchError } = await client
    .from("propiedades")
    .select("propiedad");
  if (fetchError) throw fetchError;

  const keepNames = new Set(cleaned.map((p) => p.propiedad));
  const toDelete = (existing || [])
    .map((r) => r.propiedad as string)
    .filter((name) => !keepNames.has(name));

  if (toDelete.length > 0) {
    const { error: deleteError } = await client
      .from("propiedades")
      .delete()
      .in("propiedad", toDelete);
    if (deleteError) throw deleteError;
  }
}

// ─── Config KV Helper ───────────────────────────────────────────────────────

async function getConfigValue<T>(key: string, fallback: T, client: SupabaseClient = supabase): Promise<T> {
  const { data, error } = await client
    .from("config")
    .select("value")
    .eq("key", key)
    .single();

  if (error && error.code !== "PGRST116") throw error;
  if (!data || data.value == null) return fallback;
  return data.value as T;
}

async function saveConfigValue<T>(key: string, value: T, client: SupabaseClient = supabase): Promise<void> {
  const { error } = await client.from("config").upsert(
    {
      key,
      value,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" }
  );
  if (error) throw error;
}

// ─── Budget / Presupuesto ───────────────────────────────────────────────────

const DEFAULT_BUDGET: Budget = { ingresos: {}, gastos: {}, inversiones: {} };

export async function getBudget(client: SupabaseClient = supabase): Promise<Budget> {
  const value = await getConfigValue<Budget>("presupuesto", DEFAULT_BUDGET, client);
  return {
    ingresos: value.ingresos || {},
    gastos: value.gastos || {},
    inversiones: value.inversiones || {},
    ...value,
  };
}

export async function saveBudget(budget: Budget, client: SupabaseClient = supabase): Promise<void> {
  await saveConfigValue("presupuesto", budget, client);
}

// ─── Flows / Flujo ──────────────────────────────────────────────────────────

export async function getFlows(client: SupabaseClient = supabase): Promise<Flow[]> {
  const { data, error } = await client
    .from("flows")
    .select("id, kind, name, amount, frequency, start_date, end_date, day_of_month, notes");

  if (error) throw error;
  return (data || []).map((r) => ({
    id: r.id,
    kind: r.kind as Flow["kind"],
    name: r.name,
    amount: Number(r.amount) || 0,
    frequency: r.frequency as Flow["frequency"],
    start_date: r.start_date,
    end_date: r.end_date ?? undefined,
    day_of_month: r.day_of_month ?? undefined,
    notes: r.notes ?? undefined,
  }));
}

export async function saveFlows(flows: Flow[], client: SupabaseClient = supabase): Promise<void> {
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

  if (cleaned.length > 0) {
    const { error: upsertError } = await client
      .from("flows")
      .upsert(cleaned, { onConflict: "id" });
    if (upsertError) throw upsertError;
  }

  const { data: existing, error: fetchError } = await client.from("flows").select("id");
  if (fetchError) throw fetchError;

  const keepIds = new Set(cleaned.map((f) => f.id));
  const toDelete = (existing || []).map((r) => r.id as string).filter((id) => !keepIds.has(id));

  if (toDelete.length > 0) {
    const { error: deleteError } = await client.from("flows").delete().in("id", toDelete);
    if (deleteError) throw deleteError;
  }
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

export async function getPerfil(client: SupabaseClient = supabase): Promise<PerfilConfig> {
  const parsed = await getConfigValue<PerfilConfig>("perfil", DEFAULT_PERFIL, client);
  return {
    ...DEFAULT_PERFIL,
    ...parsed,
    jubilacion_defaults: {
      ...DEFAULT_PERFIL.jubilacion_defaults,
      ...(parsed?.jubilacion_defaults || {}),
    },
  };
}

export async function savePerfil(data: PerfilConfig, client: SupabaseClient = supabase): Promise<void> {
  await saveConfigValue("perfil", data, client);
}

// ─── Vehículos ──────────────────────────────────────────────────────────────

const DEFAULT_VEHICULOS: Vehiculo[] = [
  { id: "v1", nombre: "Honda Civic", valor_original: 30000, anio_compra: 2018 },
  { id: "v2", nombre: "Honda CRV", valor_original: 17500, anio_compra: 2013 },
];

export async function getVehiculos(client: SupabaseClient = supabase): Promise<Vehiculo[]> {
  return getConfigValue<Vehiculo[]>("vehiculos", DEFAULT_VEHICULOS, client);
}

export async function saveVehiculos(data: Vehiculo[], client: SupabaseClient = supabase): Promise<void> {
  await saveConfigValue("vehiculos", data, client);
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

export async function getPuntosConfig(client: SupabaseClient = supabase): Promise<PuntosData> {
  const parsed = await getConfigValue<PuntosData>("puntos_config", DEFAULT_PUNTOS_CONFIG, client);
  const grupos = parsed.grupos?.length ? parsed.grupos : DEFAULT_PUNTOS_CONFIG.grupos;
  const categorias = (parsed.categorias || []).map((c: PuntoConfig) => ({
    ...c,
    grupo: c.grupo || "Otros",
    equivalencia_dolar: Number(c.equivalencia_dolar) || 0,
  }));
  return { categorias, grupos };
}

export async function savePuntosConfig(data: PuntosData, client: SupabaseClient = supabase): Promise<void> {
  await saveConfigValue("puntos_config", data, client);
}

// ─── Puntos DB ──────────────────────────────────────────────────────────────

export async function getPuntos(client: SupabaseClient = supabase): Promise<PuntosRecord[]> {
  const { data, error } = await client
    .from("puntos")
    .select("fecha, categoria, valor")
    .order("fecha", { ascending: true });

  if (error) throw error;

  const map = new Map<string, PuntosRecord>();
  for (const r of data || []) {
    if (!map.has(r.fecha)) map.set(r.fecha, { Fecha: r.fecha });
    map.get(r.fecha)![r.categoria] = Number(r.valor) || 0;
  }
  return Array.from(map.values()).sort((a, b) => a.Fecha.localeCompare(b.Fecha));
}

export async function appendPuntosRecord(record: PuntosRecord, client: SupabaseClient = supabase): Promise<void> {
  const { Fecha, ...cats } = record;
  const rows = Object.entries(cats).map(([cat, val]) => ({
    fecha: Fecha,
    categoria: cat,
    valor: Number(val) || 0,
    updated_at: new Date().toISOString(),
  }));

  if (rows.length === 0) return;

  const { error } = await client.from("puntos").upsert(rows, {
    onConflict: "fecha,categoria",
  });
  if (error) throw error;
}

// ─── Tarjetas ───────────────────────────────────────────────────────────────

const DEFAULT_TARJETAS: TarjetasData = {
  tarjetas: [],
  fuentes_disponible: { categorias: ["Ahorro"], cuentas_extra: [] },
};

export async function getTarjetas(client: SupabaseClient = supabase): Promise<TarjetasData> {
  const parsed = await getConfigValue<TarjetasData>("tarjetas", DEFAULT_TARJETAS, client);
  return {
    tarjetas: parsed?.tarjetas || [],
    fuentes_disponible: {
      categorias: parsed?.fuentes_disponible?.categorias || ["Ahorro"],
      cuentas_extra: parsed?.fuentes_disponible?.cuentas_extra || [],
    },
  };
}

export async function saveTarjetas(data: TarjetasData, client: SupabaseClient = supabase): Promise<void> {
  await saveConfigValue("tarjetas", data, client);
}

// ─── Préstamos ──────────────────────────────────────────────────────────────

export async function getPrestamos(client: SupabaseClient = supabase): Promise<PrestamosData> {
  const raw = await getConfigValue<PrestamosData | { data?: PrestamosData }>(
    "prestamos",
    { prestamos: [] },
    client
  );
  // Resiliencia ante formato legacy { data: { prestamos: [...] } }
  if (raw && "prestamos" in raw && Array.isArray(raw.prestamos)) {
    return raw as PrestamosData;
  }
  if (raw && "data" in raw && raw.data && Array.isArray(raw.data.prestamos)) {
    return raw.data;
  }
  return { prestamos: [] };
}

export async function savePrestamos(data: PrestamosData, client: SupabaseClient = supabase): Promise<void> {
  await saveConfigValue("prestamos", data, client);
}

// ─── Transacciones (Día a Día & Flujo de Caja Real) ─────────────────────────

export async function getTransacciones(
  options?: { year?: number; month?: string },
  client: SupabaseClient = supabase
): Promise<{ rows: Transaccion[]; tableMissing: boolean }> {
  let query = client
    .from("transacciones")
    .select(
      "id, fecha, tipo_origen, tipo_real, categoria, subcategoria, monto, cuenta, cuenta_destino, beneficiario, notas, device, clasificacion_manual"
    )
    .order("fecha", { ascending: false });

  if (options?.month) {
    const [y, m] = options.month.split("-").map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    query = query
      .gte("fecha", `${options.month}-01`)
      .lte("fecha", `${options.month}-${String(lastDay).padStart(2, "0")}`);
  } else if (options?.year) {
    query = query.gte("fecha", `${options.year}-01-01`).lte("fecha", `${options.year}-12-31`);
  }

  // Supabase pagina a 1000 por defecto; iteramos si hay mas registros
  const allRows: Transaccion[] = [];
  const pageSize = 1000;
  let from = 0;

  while (true) {
    const { data, error } = await query.range(from, from + pageSize - 1);
    if (error) {
      if (error.code === "42P01" || error.message?.includes("does not exist")) {
        return { rows: [], tableMissing: true };
      }
      throw error;
    }
    const batch = (data || []).map((r) => ({
      id: r.id,
      fecha: String(r.fecha),
      tipo_origen: r.tipo_origen as Transaccion["tipo_origen"],
      tipo_real: r.tipo_real as Transaccion["tipo_real"],
      categoria: r.categoria || "",
      subcategoria: r.subcategoria || "",
      monto: Number(r.monto) || 0,
      cuenta: r.cuenta || "",
      cuenta_destino: r.cuenta_destino || undefined,
      beneficiario: r.beneficiario || undefined,
      notas: r.notas || undefined,
      device: r.device || undefined,
      clasificacion_manual: Boolean(r.clasificacion_manual),
    }));
    allRows.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }

  return { rows: allRows, tableMissing: false };
}

export async function upsertTransacciones(
  rows: Transaccion[],
  client: SupabaseClient = supabase
): Promise<number> {
  if (rows.length === 0) return 0;

  const CHUNK_SIZE = 500;
  let totalSaved = 0;
  const now = new Date().toISOString();

  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE).map((r) => ({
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

    const { error } = await client
      .from("transacciones")
      .upsert(chunk, { onConflict: "id" });

    if (error) throw error;
    totalSaved += chunk.length;
  }

  return totalSaved;
}

export async function updateTransaccion(
  id: string,
  patch: Partial<Transaccion>,
  client: SupabaseClient = supabase
): Promise<void> {
  const { error } = await client
    .from("transacciones")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteTransaccion(
  id: string,
  client: SupabaseClient = supabase
): Promise<void> {
  const { error } = await client.from("transacciones").delete().eq("id", id);
  if (error) throw error;
}

export async function deleteTransaccionesByIds(
  ids: string[],
  client: SupabaseClient = supabase
): Promise<void> {
  if (ids.length === 0) return;
  const CHUNK_SIZE = 500;
  for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
    const chunk = ids.slice(i, i + CHUNK_SIZE);
    const { error } = await client.from("transacciones").delete().in("id", chunk);
    if (error) throw error;
  }
}

// ─── Reglas de Clasificación (Gastos vs Inversiones) ────────────────────────

export async function getReglasClasificacion(
  client: SupabaseClient = supabase
): Promise<ReglaClasificacion[]> {
  // Intentar tabla dedicada primero; si no existe, fallback a config.reglas_clasificacion
  const { data, error } = await client
    .from("reglas_clasificacion")
    .select("id, nombre, campo, operador, patron, tipo_destino, activa, prioridad")
    .order("prioridad", { ascending: true });

  if (!error && data && data.length > 0) {
    return data as ReglaClasificacion[];
  }

  if (error && error.code !== "42P01") {
    console.warn("Error leyendo reglas_clasificacion, usando config fallback:", error.message);
  }

  const fromConfig = await getConfigValue<ReglaClasificacion[]>(
    "reglas_clasificacion",
    DEFAULT_REGLAS_CLASIFICACION,
    client
  );
  return fromConfig.length > 0 ? fromConfig : DEFAULT_REGLAS_CLASIFICACION;
}

export async function saveReglasClasificacion(
  reglas: ReglaClasificacion[],
  client: SupabaseClient = supabase
): Promise<void> {
  // Siempre respaldar en config para compatibilidad inmediata
  await saveConfigValue("reglas_clasificacion", reglas, client);

  // También sincronizar en la tabla reglas_clasificacion si existe
  const { error: checkErr } = await client.from("reglas_clasificacion").select("id").limit(1);
  if (checkErr && checkErr.code === "42P01") return;

  if (reglas.length > 0) {
    const { error } = await client.from("reglas_clasificacion").upsert(
      reglas.map((r) => ({
        ...r,
        updated_at: new Date().toISOString(),
      })),
      { onConflict: "id" }
    );
    if (error) throw error;
  }

  const { data: existing } = await client.from("reglas_clasificacion").select("id");
  const keepIds = new Set(reglas.map((r) => r.id));
  const toDelete = (existing || []).map((r) => r.id as string).filter((id) => !keepIds.has(id));
  if (toDelete.length > 0) {
    await client.from("reglas_clasificacion").delete().in("id", toDelete);
  }
}

// ─── Perfiles de Usuario (Consola de Administración) ─────────────────────────

export async function getUserProfiles(
  client: SupabaseClient = supabase
): Promise<{ profiles: UserProfile[]; tableMissing: boolean }> {
  const { data, error } = await client
    .from("user_profiles")
    .select("id, email, nombre, alias, rol, activo, permisos, created_at")
    .order("created_at", { ascending: true });

  if (error) {
    if (error.code === "42P01" || error.message?.includes("does not exist")) {
      return { profiles: [], tableMissing: true };
    }
    throw error;
  }

  return {
    profiles: (data || []).map((r) => ({
      id: r.id,
      email: r.email,
      nombre: r.nombre || "",
      alias: r.alias || "",
      rol: (r.rol as UserProfile["rol"]) || "miembro",
      activo: r.activo !== false,
      permisos: (r.permisos as UserProfile["permisos"]) || {},
      created_at: r.created_at,
    })),
    tableMissing: false,
  };
}
