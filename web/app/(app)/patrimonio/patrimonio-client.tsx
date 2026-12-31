"use client";
import { useState, useMemo, useEffect } from "react";
import type { Cuenta, NetWorthRecord, Propiedad, Vehiculo } from "@/types";
import { calcularTotales, calcularAutomovilesFromList, calcularPropiedades } from "@/lib/calculations";
import { saveCuentas, appendNetWorthRecord, deleteNetWorthRecord } from "@/lib/data";
import { formatCurrency, pctChange } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Save, Lock, Unlock, Trash2, ChevronDown, ChevronUp, Download } from "lucide-react";
import { PieChart, Pie, Cell, Tooltip as RechartsTooltip, ResponsiveContainer, Legend } from "recharts";

const CATEGORIAS = ["Ahorro", "Inversion", "Jubilacion", "Deuda", "Prestamo"] as const;
const CATEGORIA_LABELS: Record<string, string> = {
  Ahorro: "Ahorro",
  Inversion: "Inversión",
  Jubilacion: "Jubilación",
  Deuda: "Deuda",
  Prestamo: "Préstamos",
};
const CATEGORIA_COLORS: Record<string, string> = {
  Ahorro: "text-sky-400",
  Inversion: "text-violet-400",
  Jubilacion: "text-amber-400",
  Deuda: "text-rose-400",
  Prestamo: "text-orange-400",
};

interface Props {
  cuentas: Cuenta[];
  historial: NetWorthRecord[];
  propiedades: Propiedad[];
  vehiculos: Vehiculo[];
  propiedadesVal: number;
  automoviles: number;
  lastValues: Record<string, number>;
  today: string;
  onReload: () => Promise<void>;
}

export function PatrimonioClient({
  cuentas,
  historial,
  propiedades,
  vehiculos,
  propiedadesVal,
  automoviles,
  lastValues,
  today,
  onReload,
}: Props) {
  const toast = useToast();
  const [values, setValues] = useState<Record<string, number>>(lastValues);
  const [locked, setLocked] = useState<Record<string, boolean>>({});
  const [fecha, setFecha] = useState(today);
  const [saving, setSaving] = useState(false);
  const [collapsedCats, setCollapsedCats] = useState<Record<string, boolean>>({});
  const [historialOpen, setHistorialOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setValues(lastValues);
  }, [lastValues]);

  const fechaYear = parseInt(fecha.slice(0, 4), 10) || new Date().getFullYear();
  const autosAtFecha = useMemo(
    () => calcularAutomovilesFromList(vehiculos, fechaYear),
    [vehiculos, fechaYear]
  );

  const totales = useMemo(
    () => calcularTotales(values, cuentas, propiedades, fecha, autosAtFecha),
    [values, cuentas, propiedades, fecha, autosAtFecha]
  );

  const sortedHistorial = useMemo(
    () => [...historial].sort((a, b) => b.Fecha.localeCompare(a.Fecha)),
    [historial]
  );
  const prev = sortedHistorial.length >= 1 ? sortedHistorial[0] : null;

  const handleSave = async () => {
    setSaving(true);
    try {
      const updatedCuentas = cuentas.map((c) => ({
        ...c,
        Ultimo_Valor: values[c.Nombre_Cuenta] ?? c.Ultimo_Valor,
      }));
      await saveCuentas(updatedCuentas);
      await appendNetWorthRecord({
        Fecha: fecha,
        Ahorro: totales.Ahorro,
        Inversion: totales.Inversion,
        Jubilacion: totales.Jubilacion,
        Deuda: totales.Deuda,
        Prestamo: totales.Prestamo,
      });
      await onReload();
      toast.success("Patrimonio guardado", `Corte al ${fecha} actualizado en cuentas e historial.`);
    } catch (err) {
      toast.error("Error al guardar patrimonio", err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteNetWorthRecord(deleteTarget);
      await onReload();
      toast.success("Registro eliminado", `Se eliminó el corte del ${deleteTarget}.`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error("Error al eliminar", err instanceof Error ? err.message : String(err));
    } finally {
      setDeleting(false);
    }
  };

  const toggleLock = (name: string) => setLocked((p) => ({ ...p, [name]: !p[name] }));
  const toggleCat = (cat: string) => setCollapsedCats((p) => ({ ...p, [cat]: !p[cat] }));

  const exportCSV = () => {
    const headers = [
      "Fecha",
      "Patrimonio",
      "Ahorro",
      "Inversión",
      "Jubilación",
      "Deuda",
      "Préstamo",
      "Propiedades",
      "Vehículos",
    ];
    const rows = sortedHistorial.map((r) => [
      r.Fecha,
      r.Patrimonio.toFixed(2),
      r.Ahorro.toFixed(2),
      r.Inversion.toFixed(2),
      r.Jubilacion.toFixed(2),
      r.Deuda.toFixed(2),
      r.Prestamo.toFixed(2),
      calcularPropiedades(propiedades, r.Fecha).toFixed(2),
      calcularAutomovilesFromList(vehiculos, parseInt(r.Fecha.slice(0, 4), 10)).toFixed(2),
    ]);
    const csv = [headers, ...rows].map((row) => row.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `patrimonio_historial_${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const donutData = [
    { name: "Ahorro", value: totales.Ahorro, color: "#38bdf8" },
    { name: "Inversión", value: totales.Inversion, color: "#a78bfa" },
    { name: "Jubilación", value: totales.Jubilacion, color: "#fbbf24" },
  ].filter((d) => d.value > 0);

  return (
    <div>
      <PageHeader title="Patrimonio" description={`Registro de valores al ${fecha}`}>
        <Input
          type="date"
          value={fecha}
          onChange={(e) => setFecha(e.target.value)}
          className="w-40"
        />
        <Button onClick={handleSave} disabled={saving}>
          <Save className="h-4 w-4" />
          {saving ? "Guardando..." : "Guardar"}
        </Button>
      </PageHeader>

      {/* Summary metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
        <StatCard
          label="Patrimonio"
          value={formatCurrency(totales.Patrimonio)}
          trend={prev ? pctChange(totales.Patrimonio, prev.Patrimonio) : undefined}
          trendLabel="vs último corte"
          valueClassName="text-primary"
        />
        <StatCard
          label="Total Financiero"
          value={formatCurrency(totales.Total)}
          trend={prev ? pctChange(totales.Total, prev.Total) : undefined}
        />
        <StatCard
          label="Disponible"
          value={formatCurrency(totales.Disponible)}
          valueClassName={totales.Disponible >= 0 ? "text-positive" : "text-destructive"}
        />
        <StatCard
          label="Propiedades"
          value={formatCurrency(totales.Propiedades || propiedadesVal)}
          subValue="valor avalúo"
        />
        <StatCard
          label="Automóviles"
          value={formatCurrency(autosAtFecha || automoviles)}
          subValue={`depreciado a ${fechaYear}`}
        />
      </div>

      {/* Visualización de Portafolio */}
      {donutData.length > 0 && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Distribución del Portafolio Financiero</CardTitle>
          </CardHeader>
          <CardContent className="flex justify-center h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={donutData}
                  innerRadius={65}
                  outerRadius={95}
                  paddingAngle={4}
                  dataKey="value"
                  stroke="none"
                >
                  {donutData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <RechartsTooltip
                  formatter={(val) => formatCurrency(Number(val))}
                  contentStyle={{
                    borderRadius: "8px",
                    border: "1px solid hsl(var(--border))",
                    backgroundColor: "hsl(var(--popover))",
                  }}
                />
                <Legend verticalAlign="bottom" height={36} />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* Account inputs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4 mb-6">
        {CATEGORIAS.map((cat) => {
          const cuentasCat = cuentas.filter((c) => c.Categoria === cat && c.Incluir);
          if (cuentasCat.length === 0) return null;
          const collapsed = collapsedCats[cat];
          const subtotal = cuentasCat.reduce((s, c) => s + (values[c.Nombre_Cuenta] ?? 0), 0);

          return (
            <Card key={cat}>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CardTitle className={CATEGORIA_COLORS[cat]}>{CATEGORIA_LABELS[cat]}</CardTitle>
                    <Badge variant="outline" className="text-xs tabular-nums">
                      {formatCurrency(subtotal)}
                    </Badge>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => toggleCat(cat)}
                    aria-label={collapsed ? "Expandir categoría" : "Colapsar categoría"}
                  >
                    {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
                  </Button>
                </div>
              </CardHeader>
              {!collapsed && (
                <CardContent className="space-y-3">
                  {cuentasCat.map((cuenta) => {
                    const currentVal = values[cuenta.Nombre_Cuenta] ?? 0;
                    const delta = currentVal - (lastValues[cuenta.Nombre_Cuenta] ?? 0);
                    return (
                      <div key={cuenta.Nombre_Cuenta} className="flex items-center gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <Label className="text-xs text-muted-foreground truncate">
                              {cuenta.Nombre_Cuenta}
                            </Label>
                            {Math.abs(delta) > 0.005 && (
                              <span
                                className={`text-[10px] font-medium tabular-nums shrink-0 ${
                                  delta > 0 ? "text-positive" : "text-destructive"
                                }`}
                              >
                                {delta > 0 ? "+" : ""}
                                {delta.toFixed(2)}
                              </span>
                            )}
                          </div>
                          <Input
                            type="number"
                            inputMode="decimal"
                            step="0.01"
                            value={currentVal}
                            onChange={(e) =>
                              !locked[cuenta.Nombre_Cuenta] &&
                              setValues((v) => ({
                                ...v,
                                [cuenta.Nombre_Cuenta]: parseFloat(e.target.value) || 0,
                              }))
                            }
                            disabled={locked[cuenta.Nombre_Cuenta]}
                            className="h-8 text-sm tabular-nums"
                          />
                        </div>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="mt-5 shrink-0"
                          onClick={() => toggleLock(cuenta.Nombre_Cuenta)}
                          title={locked[cuenta.Nombre_Cuenta] ? "Desbloquear" : "Bloquear"}
                          aria-label={locked[cuenta.Nombre_Cuenta] ? "Desbloquear cuenta" : "Bloquear cuenta"}
                        >
                          {locked[cuenta.Nombre_Cuenta] ? (
                            <Lock className="h-3.5 w-3.5 text-primary" />
                          ) : (
                            <Unlock className="h-3.5 w-3.5 text-muted-foreground" />
                          )}
                        </Button>
                      </div>
                    );
                  })}
                </CardContent>
              )}
            </Card>
          );
        })}
      </div>

      {/* Historical records */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between w-full">
            <button
              type="button"
              className="flex items-center gap-2 text-left flex-1 cursor-pointer"
              onClick={() => setHistorialOpen((o) => !o)}
            >
              <CardTitle>Historial ({historial.length} registros)</CardTitle>
              {historialOpen ? (
                <ChevronUp className="h-4 w-4 text-muted-foreground" />
              ) : (
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
              )}
            </button>
            <Button variant="outline" size="sm" onClick={exportCSV} className="shrink-0 gap-1.5">
              <Download className="h-3.5 w-3.5" />
              CSV
            </Button>
          </div>
        </CardHeader>
        {historialOpen && (
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="px-4 py-2.5 text-left font-medium text-muted-foreground text-xs">Fecha</th>
                    <th className="px-4 py-2.5 text-right font-medium text-muted-foreground text-xs">Patrimonio</th>
                    <th className="px-4 py-2.5 text-right font-medium text-muted-foreground text-xs">Ahorro</th>
                    <th className="px-4 py-2.5 text-right font-medium text-muted-foreground text-xs">Inversión</th>
                    <th className="px-4 py-2.5 text-right font-medium text-muted-foreground text-xs">Deuda</th>
                    <th className="px-4 py-2.5 text-right font-medium text-muted-foreground text-xs">Préstamo</th>
                    <th className="px-4 py-2.5 text-right font-medium text-muted-foreground text-xs">Propiedades</th>
                    <th className="px-4 py-2.5 text-right font-medium text-muted-foreground text-xs">Vehículos</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody>
                  {sortedHistorial.map((r) => (
                    <tr key={r.Fecha} className="border-b border-border/50 hover:bg-accent/30 transition-colors">
                      <td className="px-4 py-2.5 text-muted-foreground whitespace-nowrap">{r.Fecha}</td>
                      <td className="px-4 py-2.5 text-right font-medium tabular-nums text-primary whitespace-nowrap">
                        {formatCurrency(r.Patrimonio)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">{formatCurrency(r.Ahorro)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">{formatCurrency(r.Inversion)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-destructive whitespace-nowrap">{formatCurrency(r.Deuda)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-orange-400 whitespace-nowrap">{formatCurrency(r.Prestamo)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-emerald-400 whitespace-nowrap">
                        {formatCurrency(r.Propiedades)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-sky-400 whitespace-nowrap">
                        {formatCurrency(r.Automoviles)}
                      </td>
                      <td className="px-4 py-2.5">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setDeleteTarget(r.Fecha)}
                          className="hover:text-destructive"
                          aria-label={`Eliminar registro ${r.Fecha}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Eliminar registro histórico"
        description={`¿Seguro que deseas eliminar el registro de patrimonio del ${deleteTarget}? Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar"
        loading={deleting}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
