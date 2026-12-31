"use client";

import { useCallback, useEffect, useState } from "react";
import { PresupuestoClient } from "./presupuesto-client";
import { getBudget } from "@/lib/data";
import type { Budget } from "@/types";

export default function PresupuestoPage() {
  const [budget, setBudget] = useState<Budget>({ ingresos: {}, gastos: {}, inversiones: {} });
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const data = await getBudget();
      setBudget(data);
    } catch (error) {
      console.error("Error loading budget:", error);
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
          <p className="mt-4 text-muted-foreground">Cargando presupuesto...</p>
        </div>
      </div>
    );
  }

  return <PresupuestoClient initialBudget={budget} onReload={loadData} />;
}
