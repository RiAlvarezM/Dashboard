"use client";

import { useCallback, useEffect, useState } from "react";
import { getCuentas, getTarjetas } from "@/lib/data";
import { FlujoMensualClient } from "./flujo-mensual-client";
import type { Cuenta, TarjetaConfig, TarjetasData } from "@/types";

export default function FlujoMensualPage() {
  const [cuentas, setCuentas] = useState<Cuenta[]>([]);
  const [tarjetasConfig, setTarjetasConfig] = useState<TarjetasData>({
    tarjetas: [],
    fuentes_disponible: { categorias: ["Ahorro"], cuentas_extra: [] },
  });
  const [tarjetas, setTarjetas] = useState<(TarjetaConfig & { saldo: number })[]>([]);
  const [disponible, setDisponible] = useState(0);
  const [cuentasDisponible, setCuentasDisponible] = useState<{ nombre: string; valor: number }[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const [cuentasList, cfg] = await Promise.all([getCuentas(), getTarjetas()]);
      setCuentas(cuentasList);
      setTarjetasConfig(cfg);

      const { fuentes_disponible } = cfg;
      const cats = fuentes_disponible?.categorias || ["Ahorro"];
      const extras = fuentes_disponible?.cuentas_extra || [];

      const isSourceAccount = (c: Cuenta) =>
        c.Incluir && (cats.includes(c.Categoria) || extras.includes(c.Nombre_Cuenta));

      const disponibleAmount = cuentasList
        .filter(isSourceAccount)
        .reduce((s, c) => s + c.Ultimo_Valor, 0);

      const cuentasDisponibleList = cuentasList
        .filter(isSourceAccount)
        .map((c) => ({ nombre: c.Nombre_Cuenta, valor: c.Ultimo_Valor }))
        .filter((c) => c.valor > 0)
        .sort((a, b) => b.valor - a.valor);

      const tarjetasWithSaldo = (cfg.tarjetas || []).map((t) => {
        if (t.tipo === "servicio" || !t.cuenta_ref) {
          return { ...t, saldo: Number(t.saldo) || 0 };
        }
        const linked = cuentasList.find((c) => c.Nombre_Cuenta === t.cuenta_ref);
        return {
          ...t,
          saldo: linked ? linked.Ultimo_Valor : Number(t.saldo) || 0,
        };
      });

      setTarjetas(tarjetasWithSaldo);
      setDisponible(disponibleAmount);
      setCuentasDisponible(cuentasDisponibleList);
    } catch (error) {
      console.error("Error loading flujo mensual:", error);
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
          <p className="mt-4 text-muted-foreground">Cargando flujo mensual...</p>
        </div>
      </div>
    );
  }

  return (
    <FlujoMensualClient
      tarjetas={tarjetas}
      tarjetasConfig={tarjetasConfig}
      cuentas={cuentas}
      disponible={disponible}
      cuentasDisponible={cuentasDisponible}
      onReload={loadData}
    />
  );
}
