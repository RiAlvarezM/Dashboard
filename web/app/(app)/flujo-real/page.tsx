"use client";

import { useCallback, useEffect, useState } from "react";
import { getTransacciones, getReglasClasificacion } from "@/lib/data";
import { DEFAULT_REGLAS_CLASIFICACION } from "@/lib/expense-parser";
import { FlujoRealClient } from "./flujo-real-client";
import type { Transaccion, ReglaClasificacion } from "@/types";

export default function FlujoRealPage() {
  const [transacciones, setTransacciones] = useState<Transaccion[]>([]);
  const [reglas, setReglas] = useState<ReglaClasificacion[]>(DEFAULT_REGLAS_CLASIFICACION);
  const [tableMissing, setTableMissing] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const [txRes, rules] = await Promise.all([
        getTransacciones(),
        getReglasClasificacion(),
      ]);
      setTransacciones(txRes.rows);
      setTableMissing(txRes.tableMissing);
      setReglas(rules);
    } catch (error) {
      console.error("Error loading flujo real:", error);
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
      onReload={loadData}
    />
  );
}
