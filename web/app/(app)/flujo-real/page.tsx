"use client";

import { useCallback, useEffect, useState } from "react";
import { getTransacciones, getReglasClasificacion, getAuthHeaders } from "@/lib/data";
import { DEFAULT_REGLAS_CLASIFICACION } from "@/lib/expense-parser";
import { FlujoRealClient } from "./flujo-real-client";
import type { Transaccion, ReglaClasificacion } from "@/types";

export default function FlujoRealPage() {
  const [transacciones, setTransacciones] = useState<Transaccion[]>([]);
  const [reglas, setReglas] = useState<ReglaClasificacion[]>(DEFAULT_REGLAS_CLASIFICACION);
  const [tableMissing, setTableMissing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoadError(null);
    try {
      const txRes = await getTransacciones();
      let rules = DEFAULT_REGLAS_CLASIFICACION;
      try {
        rules = await getReglasClasificacion();
      } catch (ruleErr) {
        console.warn("No se pudieron leer reglas personalizadas, usando defaults:", ruleErr);
      }
      setTransacciones(txRes.rows);
      setTableMissing(txRes.tableMissing);
      setReglas(rules);
    } catch (clientErr) {
      const clientMsg = clientErr instanceof Error ? clientErr.message : String(clientErr);
      console.warn("Lectura directa de Firestore falló, intentando fallback API:", clientMsg);

      // Fallback autenticado vía Firebase Admin SDK si las reglas cliente aún no están publicadas
      try {
        const headers = await getAuthHeaders();
        const res = await fetch("/api/flujo-real", { headers });
        if (res.ok) {
          const data = (await res.json()) as {
            rows: Transaccion[];
            rules: ReglaClasificacion[];
          };
          setTransacciones(data.rows || []);
          setReglas(data.rules?.length ? data.rules : DEFAULT_REGLAS_CLASIFICACION);
          setTableMissing(false);
          setLoadError(null);
          return;
        }
      } catch (apiErr) {
        console.error("Fallback API también falló:", apiErr);
      }

      setLoadError(clientMsg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
          <p className="mt-4 text-muted-foreground">Cargando movimientos y flujo de caja real...</p>
        </div>
      </div>
    );
  }

  return (
    <FlujoRealClient
      initialTransacciones={transacciones}
      initialReglas={reglas}
      tableMissing={tableMissing}
      loadError={loadError}
      onReload={loadData}
    />
  );
}
