"use client";

import { useCallback, useEffect, useState } from "react";
import { PuntosClient } from "./puntos-client";
import { getPuntos, getPuntosConfig } from "@/lib/data";
import type { PuntosRecord, PuntosData } from "@/types";

const DEFAULT_CONFIG: PuntosData = {
  categorias: [],
  grupos: [],
};

export default function PuntosPage() {
  const [puntos, setPuntos] = useState<PuntosRecord[]>([]);
  const [config, setConfig] = useState<PuntosData>(DEFAULT_CONFIG);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const [p, c] = await Promise.all([getPuntos(), getPuntosConfig()]);
      setPuntos(p);
      setConfig(c);
    } catch (error) {
      console.error("Error loading puntos:", error);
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
          <p className="mt-4 text-muted-foreground">Cargando puntos...</p>
        </div>
      </div>
    );
  }

  return <PuntosClient initialPuntos={puntos} config={config} onReload={loadData} />;
}
