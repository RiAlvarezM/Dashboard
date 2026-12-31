"use client";

import { useState, useEffect, useMemo } from "react";
import type { AmortizacionRecord, PrestamosData } from "@/types";
import { savePrestamos } from "@/lib/data";
import { formatCurrency, formatNumber } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatCard } from "@/components/ui/stat-card";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Upload, Save, Landmark, Plus, Trash2, Pencil, Check } from "lucide-react";

interface Props {
  initialData: PrestamosData;
  onReload: () => Promise<void>;
}

function parseCurrency(val: string | undefined): number {
  if (!val || val.trim() === "") return 0;
  const cleaned = val.replace(/[^-0-9.]/g, "");
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

const MONTHS_ES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

function parseMesToYM(mes: string): string | null {
  const clean = mes.trim().toLowerCase();
  const match = clean.match(/([a-záéíóú]+)\s+(\d{4})/);
  if (!match) return null;
  const idx = MONTHS_ES.findIndex((m) => m.startsWith(match[1].slice(0, 3)));
  if (idx < 0) return null;
  return `${match[2]}-${String(idx + 1).padStart(2, "0")}`;
}

export function PrestamosClient({ initialData, onReload }: Props) {
  const toast = useToast();
  const [data, setData] = useState<PrestamosData>(initialData);
  const [selectedId, setSelectedId] = useState<string>(
    initialData.prestamos.length > 0 ? initialData.prestamos[0].id : ""
  );
  const [importText, setImportText] = useState("");
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);

  useEffect(() => {
    setData(initialData);
    if (!selectedId && initialData.prestamos.length > 0) {
      setSelectedId(initialData.prestamos[0].id);
    }
  }, [initialData, selectedId]);

  const selectedPrestamo = data.prestamos.find((p) => p.id === selectedId) || null;
  const amortizacion = selectedPrestamo?.amortizacion || [];

  const handleImport = () => {
    const lines = importText.split("\n").filter((l) => l.trim() !== "");
    const records: AmortizacionRecord[] = [];
    let lastAno = 0;

    for (const line of lines) {
      const cols = line.split("\t").map((c) => c.trim());
      const parsedAno = parseInt(cols[0], 10);
      if (!isNaN(parsedAno)) lastAno = parsedAno;

      const rawMes = cols[1] || "";
      const pagoNum = parseInt(cols[2] || "", 10);
      if (isNaN(pagoNum) || pagoNum <= 0) continue;

      records.push({
        ano: lastAno,
        mes: rawMes,
        pago_num: pagoNum,
        neto: parseCurrency(cols[3]),
        total: parseCurrency(cols[4]),
        capital: parseCurrency(cols[5]),
        extra: parseCurrency(cols[6]),
        interes: parseCurrency(cols[7]),
        mantenimiento: parseCurrency(cols[8]),
        feci: parseCurrency(cols[9]),
        gastos: parseCurrency(cols[10]),
        alquiler: parseCurrency(cols[11]),
        balance: parseCurrency(cols[12]),
        balance_teorico: parseCurrency(cols[13]),
        capital_acum: parseCurrency(cols[16] || cols[15]),
        interes_acum: parseCurrency(cols[17] || cols[16]),
        pagado_total: parseCurrency(cols[18] || cols[17]),
        porcentaje: parseCurrency(cols[19] || cols[18]),
        notas: cols[20] || cols[19] || "",
      });
    }

    if (records.length > 0 && selectedId) {
      setData((prev) => ({
        prestamos: prev.prestamos.map((p) =>
          p.id === selectedId ? { ...p, amortizacion: records } : p
        ),
      }));
      setIsImportOpen(false);
      setImportText("");
      toast.success("Tabla importada", `${records.length} cuotas cargadas. Recuerda presionar Guardar.`);
    } else if (!selectedId) {
      toast.error("Selecciona un préstamo primero");
    } else {
      toast.error("Sin filas válidas", "Verifica que copiaste las filas separadas por tabulaciones desde Excel.");
    }
  };

  const handleAddPrestamo = () => {
    const id = `prestamo-${Date.now()}`;
    const nombre = `Nuevo Préstamo ${data.prestamos.length + 1}`;
    setData((prev) => ({
      prestamos: [...prev.prestamos, { id, nombre, tipo: "hipoteca", amortizacion: [] }],
    }));
    setSelectedId(id);
    setDraftName(nombre);
    setEditingName(true);
  };

  const handleRenameConfirm = () => {
    const clean = draftName.trim();
    if (!clean || !selectedId) return;
    setData((prev) => ({
      prestamos: prev.prestamos.map((p) => (p.id === selectedId ? { ...p, nombre: clean } : p)),
    }));
    setEditingName(false);
  };

  const handleDeletePrestamo = () => {
    if (!selectedId) return;
    const remaining = data.prestamos.filter((p) => p.id !== selectedId);
    setData({ prestamos: remaining });
    setSelectedId(remaining[0]?.id || "");
    setDeleteOpen(false);
    toast.info("Préstamo eliminado de la lista", "Presiona Guardar para confirmar el cambio en Firebase.");
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await savePrestamos(data);
      await onReload();
      toast.success("Préstamos guardados", "Los datos de amortización se guardaron correctamente.");
    } catch (error) {
      toast.error("Error al guardar préstamos", error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  // Detecta el mes actual o el último mes pagado hasta hoy (en lugar de la última fila futura)
  const currentRecord = useMemo(() => {
    if (amortizacion.length === 0) return null;
    const nowYM = new Date().toISOString().slice(0, 7);
    const pastOrCurrent = amortizacion.filter((r) => {
      const ym = parseMesToYM(r.mes);
      return ym !== null && ym <= nowYM;
    });
    if (pastOrCurrent.length > 0) {
      return pastOrCurrent[pastOrCurrent.length - 1];
    }
    return amortizacion[amortizacion.length - 1];
  }, [amortizacion]);

  const totalCapitalPaid = currentRecord ? currentRecord.capital_acum : 0;
  const currentBalance = currentRecord ? currentRecord.balance : 0;
  const initialPrincipal = totalCapitalPaid + currentBalance;
  const progressPct =
    initialPrincipal > 0 ? Math.min(100, (totalCapitalPaid / initialPrincipal) * 100) : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Préstamos y Amortizaciones"
        description="Seguimiento de hipotecas y préstamos personales"
      >
        <div className="flex items-center gap-2">
          <Select value={selectedId} onValueChange={(v) => { setSelectedId(v); setEditingName(false); }}>
            <SelectTrigger className="w-[200px]">
              <SelectValue placeholder="Seleccionar Préstamo" />
            </SelectTrigger>
            <SelectContent>
              {data.prestamos.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.nombre}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" size="icon" onClick={handleAddPrestamo} title="Agregar préstamo" aria-label="Agregar préstamo">
            <Plus className="h-4 w-4" />
          </Button>
        </div>
      </PageHeader>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {editingName && selectedPrestamo ? (
            <div className="flex items-center gap-1.5">
              <Input
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleRenameConfirm()}
                className="h-8 w-56 text-sm"
                autoFocus
              />
              <Button size="icon-sm" variant="default" onClick={handleRenameConfirm} aria-label="Confirmar nombre">
                <Check className="h-3.5 w-3.5" />
              </Button>
            </div>
          ) : (
            <>
              <h3 className="text-lg font-medium">{selectedPrestamo?.nombre || "Ningún préstamo seleccionado"}</h3>
              {selectedPrestamo && (
                <>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => {
                      setDraftName(selectedPrestamo.nombre);
                      setEditingName(true);
                    }}
                    title="Renombrar préstamo"
                    aria-label="Renombrar préstamo"
                  >
                    <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setDeleteOpen(true)}
                    className="hover:text-destructive"
                    title="Eliminar préstamo"
                    aria-label="Eliminar préstamo"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </>
              )}
            </>
          )}
        </div>

        <div className="flex gap-2">
          <Dialog open={isImportOpen} onOpenChange={setIsImportOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm" disabled={!selectedId}>
                <Upload className="h-4 w-4" />
                Importar Excel
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-3xl">
              <DialogHeader>
                <DialogTitle>Importar a {selectedPrestamo?.nombre}</DialogTitle>
                <DialogDescription>
                  Copia las filas desde tu Excel y pégalas aquí (separadas por tabulaciones).
                </DialogDescription>
              </DialogHeader>
              <div className="mt-4 space-y-4">
                <Textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder="Pega aquí los datos de Excel..."
                  className="font-mono text-xs h-[300px]"
                />
                <Button onClick={handleImport} className="w-full">
                  Procesar y Cargar Tabla
                </Button>
              </div>
            </DialogContent>
          </Dialog>
          <Button onClick={handleSave} disabled={saving} size="sm">
            <Save className="h-4 w-4" />
            {saving ? "Guardando..." : "Guardar"}
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard
          label="Balance Actual"
          value={formatCurrency(currentBalance)}
          subValue={currentRecord ? `al ${currentRecord.mes}` : "Sin registros"}
          valueClassName="text-destructive"
        />
        <StatCard
          label="Capital Pagado"
          value={formatCurrency(totalCapitalPaid)}
          subValue="Acumulado a la fecha"
          valueClassName="text-positive"
        />
        <StatCard
          label="Avance Real"
          value={`${formatNumber(progressPct, 1)}%`}
          subValue="Capital amortizado"
          valueClassName="text-amber-400"
        />
        <StatCard
          label="Cuota Actual"
          value={currentRecord ? formatCurrency(currentRecord.total) : formatCurrency(0)}
          subValue={currentRecord ? `Pago #${currentRecord.pago_num}` : ""}
          valueClassName="text-sky-400"
        />
      </div>

      {/* Visual Progress Bar */}
      {initialPrincipal > 0 && (
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Progreso de amortización de capital</span>
            <span className="tabular-nums font-medium text-foreground">{progressPct.toFixed(1)}% pagado</span>
          </div>
          <div className="h-2.5 rounded-full bg-secondary overflow-hidden">
            <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
      )}

      {/* Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm flex items-center gap-2">
            <Landmark className="h-4 w-4 text-muted-foreground" />
            Tabla de Amortización ({amortizacion.length} meses)
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-hidden">
          {amortizacion.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              Este préstamo aún no tiene cuotas. Usa <strong className="text-foreground">Importar Excel</strong> para cargar su tabla.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[600px]">
              <table className="w-full text-xs text-left whitespace-nowrap">
                <thead className="sticky top-0 bg-card z-10 shadow-sm">
                  <tr className="border-b border-border/50">
                    <th className="px-3 py-2 font-medium text-muted-foreground">#</th>
                    <th className="px-3 py-2 font-medium text-muted-foreground">Mes</th>
                    <th className="px-3 py-2 font-medium text-muted-foreground text-right">Cuota Total</th>
                    <th className="px-3 py-2 font-medium text-muted-foreground text-right">A Capital</th>
                    <th className="px-3 py-2 font-medium text-muted-foreground text-right text-positive">Abono Extra</th>
                    <th className="px-3 py-2 font-medium text-muted-foreground text-right text-amber-500">Interés</th>
                    <th className="px-3 py-2 font-medium text-muted-foreground text-right">Balance</th>
                    <th className="px-3 py-2 font-medium text-muted-foreground text-right text-sky-400">Tasa %</th>
                    <th className="px-3 py-2 font-medium text-muted-foreground">Notas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/30">
                  {amortizacion.map((row, idx) => (
                    <tr
                      key={idx}
                      className={`hover:bg-muted/50 transition-colors ${
                        currentRecord?.pago_num === row.pago_num ? "bg-primary/10" : ""
                      } ${row.balance <= 0 ? "opacity-40" : ""}`}
                    >
                      <td className="px-3 py-2 text-muted-foreground">{row.pago_num}</td>
                      <td className="px-3 py-2 font-medium">{row.mes}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(row.total)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(row.capital)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-positive font-medium">
                        {row.extra > 0 ? formatCurrency(row.extra) : "-"}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-amber-500/80">{formatCurrency(row.interes)}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold">{formatCurrency(row.balance)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-sky-400">{formatNumber(row.porcentaje, 2)}%</td>
                      <td className="px-3 py-2 text-[10px] text-muted-foreground max-w-[200px] truncate" title={row.notas}>
                        {row.notas}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Eliminar préstamo"
        description={`¿Deseas eliminar "${selectedPrestamo?.nombre}" y su tabla de amortización?`}
        confirmLabel="Eliminar"
        onConfirm={handleDeletePrestamo}
      />
    </div>
  );
}
