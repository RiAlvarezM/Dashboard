"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import type {
  Transaccion,
  ReglaClasificacion,
  TipoReal,
  ReglaCampo,
  ReglaOperador,
} from "@/types";
import {
  parseExpenseAppCSV,
  calcularFlujoCajaReal,
  reaplicarReglas,
  conciliarImportacion,
  type ParsedExpenseExport,
  type ConflictResolution,
} from "@/lib/expense-parser";
import {
  upsertTransacciones,
  updateTransaccion,
  deleteTransaccion,
  deleteTransaccionesByIds,
  saveReglasClasificacion,
} from "@/lib/data";
import { formatCurrency, cn } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Upload,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Save,
  RefreshCw,
  ArrowRight,
  AlertTriangle,
  FileSpreadsheet,
  Filter,
  CheckCircle2,
  GitCompareArrows,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  Cell,
} from "recharts";

interface Props {
  initialTransacciones: Transaccion[];
  initialReglas: ReglaClasificacion[];
  tableMissing: boolean;
  loadError?: string | null;
  onReload: () => Promise<void>;
}

const CAT_COLORS = [
  "#f87171", "#fb923c", "#fbbf24", "#34d399", "#38bdf8",
  "#818cf8", "#a78bfa", "#e879f9", "#4ade80", "#67e8f9",
];

const TIPO_LABELS: Record<TipoReal, string> = {
  ingreso: "Ingreso",
  gasto: "Gasto Real",
  inversion: "Inversión",
  transferencia: "Transferencia",
};

function ChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ name: string; value: number; color: string }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border bg-popover p-3 shadow-xl">
      <p className="text-xs font-medium text-muted-foreground mb-2">{label}</p>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center justify-between gap-4 text-sm">
          <div className="flex items-center gap-1.5">
            <div className="h-2 w-2 rounded-full" style={{ background: p.color }} />
            <span className="text-muted-foreground">{p.name}</span>
          </div>
          <span className="font-semibold tabular-nums">{formatCurrency(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

export function FlujoRealClient({
  initialTransacciones,
  initialReglas,
  tableMissing,
  loadError,
  onReload,
}: Props) {
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [activeTab, setActiveTab] = useState<string>(
    initialTransacciones.length === 0 ? "importar" : "resumen"
  );
  const [transacciones, setTransacciones] = useState<Transaccion[]>(initialTransacciones);
  const [reglas, setReglas] = useState<ReglaClasificacion[]>(initialReglas);
  const [selectedYear, setSelectedYear] = useState<string>("ALL");
  const [selectedMonth, setSelectedMonth] = useState<string>("ALL");
  const [excluirImpuestos, setExcluirImpuestos] = useState(false);

  // Import & reconciliation state
  const [csvText, setCsvText] = useState("");
  const [fileName, setFileName] = useState<string>("");
  const [importing, setImporting] = useState(false);
  const [conflictDecisions, setConflictDecisions] = useState<Record<string, ConflictResolution>>({});

  // Manual entry dialog
  const [newTxOpen, setNewTxOpen] = useState(false);
  const [newTx, setNewTx] = useState({
    fecha: new Date().toISOString().split("T")[0],
    tipo_real: "gasto" as TipoReal,
    categoria: "Alimentos",
    subcategoria: "",
    monto: "",
    cuenta: "",
    notas: "",
  });

  // Movements filters
  const [search, setSearch] = useState("");
  const [filterTipo, setFilterTipo] = useState<string>("ALL");
  const [filterCat, setFilterCat] = useState<string>("ALL");
  const [visibleLimit, setVisibleLimit] = useState(100);
  const [deleteTxId, setDeleteTxId] = useState<string | null>(null);

  // Rules saving
  const [savingRules, setSavingRules] = useState(false);

  useEffect(() => {
    setTransacciones(initialTransacciones);
  }, [initialTransacciones]);

  useEffect(() => {
    setReglas(initialReglas);
  }, [initialReglas]);

  // Available years & months
  const availableYears = useMemo(() => {
    const s = new Set<string>();
    transacciones.forEach((t) => s.add(t.fecha.slice(0, 4)));
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [transacciones]);

  const availableMonths = useMemo(() => {
    const s = new Set<string>();
    transacciones.forEach((t) => {
      if (selectedYear === "ALL" || t.fecha.startsWith(selectedYear)) {
        s.add(t.fecha.slice(0, 7));
      }
    });
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [transacciones, selectedYear]);

  // Filtered by period
  const periodTx = useMemo(() => {
    return transacciones.filter((t) => {
      if (selectedMonth !== "ALL") return t.fecha.startsWith(selectedMonth);
      if (selectedYear !== "ALL") return t.fecha.startsWith(selectedYear);
      return true;
    });
  }, [transacciones, selectedYear, selectedMonth]);

  // Real Cash Flow Summary
  const summary = useMemo(
    () => calcularFlujoCajaReal(periodTx, { excluirImpuestos }),
    [periodTx, excluirImpuestos]
  );

  // Categories for filter dropdown
  const categoriesInPeriod = useMemo(() => {
    const s = new Set<string>();
    periodTx.forEach((t) => t.categoria && s.add(t.categoria));
    return Array.from(s).sort();
  }, [periodTx]);

  // Filtered movements table
  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return periodTx.filter((t) => {
      if (filterTipo !== "ALL" && t.tipo_real !== filterTipo) return false;
      if (filterCat !== "ALL" && t.categoria !== filterCat) return false;
      if (q) {
        const hay = `${t.categoria} ${t.subcategoria} ${t.cuenta} ${t.notas || ""} ${t.beneficiario || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [periodTx, filterTipo, filterCat, search]);

  const transferencias = useMemo(
    () => periodTx.filter((t) => t.tipo_real === "transferencia"),
    [periodTx]
  );

  // CSV parse & live reconciliation against existing transacciones
  const parsedPreview: ParsedExpenseExport | null = useMemo(() => {
    if (!csvText.trim()) return null;
    return parseExpenseAppCSV(csvText, reglas);
  }, [csvText, reglas]);

  const reconciliation = useMemo(() => {
    if (!parsedPreview) return null;
    return conciliarImportacion(parsedPreview.transacciones, transacciones);
  }, [parsedPreview, transacciones]);

  // Default every conflict to "skip" (conservador: no duplica ni pisa nada sin permiso)
  useEffect(() => {
    if (!reconciliation) {
      setConflictDecisions({});
      return;
    }
    setConflictDecisions((prev) => {
      const next: Record<string, ConflictResolution> = {};
      for (const c of reconciliation.conflictos) {
        next[c.key] = prev[c.key] || "skip";
      }
      return next;
    });
  }, [reconciliation]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result || ""));
    };
    reader.readAsText(file, "UTF-8");
    e.target.value = "";
  };

  const setAllConflicts = (action: ConflictResolution) => {
    if (!reconciliation) return;
    const next: Record<string, ConflictResolution> = {};
    for (const c of reconciliation.conflictos) {
      next[c.key] = action;
    }
    setConflictDecisions(next);
  };

  const applyPlanCounts = useMemo(() => {
    if (!reconciliation) return { toInsert: 0, toReplace: 0, toSkip: 0 };
    let toReplace = 0;
    let extraInsert = 0;
    let conflictSkip = 0;
    for (const c of reconciliation.conflictos) {
      const d = conflictDecisions[c.key] || "skip";
      if (d === "replace") toReplace++;
      else if (d === "insert") extraInsert++;
      else conflictSkip++;
    }
    return {
      toInsert: reconciliation.nuevos.length + extraInsert,
      toReplace,
      toSkip: reconciliation.exactos.length + conflictSkip,
    };
  }, [reconciliation, conflictDecisions]);

  const handleConfirmImport = async () => {
    if (!reconciliation) {
      toast.error("CSV vacío o no reconocido", "Verifica que tenga los encabezados del export (Fecha,Categoría,SubCategoría,Total Gasto...).");
      return;
    }

    const rowsToUpsert: Transaccion[] = [...reconciliation.nuevos];
    const idsToDelete: string[] = [];

    for (const c of reconciliation.conflictos) {
      const decision = conflictDecisions[c.key] || "skip";
      if (decision === "replace") {
        // Conserva clasificación manual previa si el usuario la marcó a mano
        const mergedIncoming: Transaccion = c.existing.clasificacion_manual
          ? {
              ...c.incoming,
              tipo_real: c.existing.tipo_real,
              clasificacion_manual: true,
            }
          : c.incoming;
        rowsToUpsert.push(mergedIncoming);
        if (c.existing.id !== c.incoming.id) {
          idsToDelete.push(c.existing.id);
        }
      } else if (decision === "insert") {
        rowsToUpsert.push(c.incoming);
      }
    }

    if (rowsToUpsert.length === 0 && idsToDelete.length === 0) {
      toast.info(
        "Todo ya está conciliado",
        `${reconciliation.exactos.length} movimientos ya existían y no había nuevos por agregar.`
      );
      return;
    }

    setImporting(true);
    try {
      if (tableMissing) {
        const delSet = new Set(idsToDelete);
        const merged = new Map<string, Transaccion>();
        transacciones.forEach((t) => {
          if (!delSet.has(t.id)) merged.set(t.id, t);
        });
        rowsToUpsert.forEach((t) => merged.set(t.id, t));
        setTransacciones(
          Array.from(merged.values()).sort((a, b) => b.fecha.localeCompare(a.fecha))
        );
        setCsvText("");
        setFileName("");
        setActiveTab("resumen");
        toast.info(
          "Conciliado en vista previa local",
          `${applyPlanCounts.toInsert} nuevos, ${applyPlanCounts.toReplace} reemplazados, ${applyPlanCounts.toSkip} omitidos. Configura Firebase Firestore para persistir permanentemente.`
        );
        return;
      }

      if (idsToDelete.length > 0) {
        await deleteTransaccionesByIds(idsToDelete);
      }
      if (rowsToUpsert.length > 0) {
        await upsertTransacciones(rowsToUpsert);
      }
      await onReload();
      setCsvText("");
      setFileName("");
      setActiveTab("resumen");
      toast.success(
        "Conciliación completada",
        `${applyPlanCounts.toInsert} nuevos agregados · ${applyPlanCounts.toReplace} reemplazados · ${applyPlanCounts.toSkip} existentes omitidos sin perder cambios.`
      );
    } catch (err) {
      toast.error("Error al conciliar CSV", err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  };

  const handleReclassify = async (tx: Transaccion, newTipo: TipoReal) => {
    setTransacciones((prev) =>
      prev.map((t) =>
        t.id === tx.id ? { ...t, tipo_real: newTipo, clasificacion_manual: true } : t
      )
    );
    if (tableMissing) return;
    try {
      await updateTransaccion(tx.id, { tipo_real: newTipo, clasificacion_manual: true }, tx.fecha);
      toast.success("Clasificación actualizada", `"${tx.subcategoria || tx.categoria}" → ${TIPO_LABELS[newTipo]}`);
    } catch (err) {
      toast.error("Error al actualizar", err instanceof Error ? err.message : String(err));
    }
  };

  const handleAddManualTx = async () => {
    const monto = parseFloat(newTx.monto) || 0;
    if (!newTx.categoria.trim() || monto === 0) {
      toast.error("Completa categoría y monto");
      return;
    }
    const tx: Transaccion = {
      id: `tx-manual-${Date.now()}`,
      fecha: newTx.fecha,
      tipo_origen: newTx.tipo_real === "ingreso" ? "ingreso" : newTx.tipo_real === "transferencia" ? "transferencia" : "gasto",
      tipo_real: newTx.tipo_real,
      categoria: newTx.categoria.trim(),
      subcategoria: newTx.subcategoria.trim(),
      monto,
      cuenta: newTx.cuenta.trim(),
      notas: newTx.notas.trim(),
      clasificacion_manual: true,
    };

    setTransacciones((prev) => [tx, ...prev]);
    setNewTxOpen(false);
    setNewTx({
      fecha: new Date().toISOString().split("T")[0],
      tipo_real: "gasto",
      categoria: "Alimentos",
      subcategoria: "",
      monto: "",
      cuenta: "",
      notas: "",
    });

    if (!tableMissing) {
      try {
        await upsertTransacciones([tx]);
        toast.success("Movimiento registrado");
      } catch (err) {
        toast.error("Error al guardar movimiento", err instanceof Error ? err.message : String(err));
      }
    }
  };

  const handleDeleteTx = async () => {
    if (!deleteTxId) return;
    const id = deleteTxId;
    const found = transacciones.find((t) => t.id === id);
    setTransacciones((prev) => prev.filter((t) => t.id !== id));
    setDeleteTxId(null);
    if (tableMissing) return;
    try {
      await deleteTransaccion(id, found?.fecha);
      toast.success("Movimiento eliminado");
    } catch (err) {
      toast.error("Error al eliminar", err instanceof Error ? err.message : String(err));
    }
  };

  // Rules management
  const addRule = () => {
    setReglas((prev) => [
      ...prev,
      {
        id: `rule-${Date.now()}`,
        nombre: "Nueva regla",
        campo: "subcategoria",
        operador: "contains",
        patron: "",
        tipo_destino: "inversion",
        activa: true,
        prioridad: prev.length + 10,
      },
    ]);
  };

  const updateRule = (id: string, patch: Partial<ReglaClasificacion>) => {
    setReglas((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const deleteRule = (id: string) => {
    setReglas((prev) => prev.filter((r) => r.id !== id));
  };

  const handleSaveAndApplyRules = async () => {
    setSavingRules(true);
    try {
      await saveReglasClasificacion(reglas);
      const { updated, changedCount } = reaplicarReglas(transacciones, reglas, false);
      setTransacciones(updated);
      if (!tableMissing && changedCount > 0) {
        const changedRows = updated.filter(
          (u, idx) => u.tipo_real !== transacciones[idx]?.tipo_real
        );
        await upsertTransacciones(changedRows);
      }
      toast.success(
        "Reglas guardadas y aplicadas",
        changedCount > 0
          ? `${changedCount} movimientos fueron reclasificados automáticamente.`
          : "Reglas guardadas. No hubo cambios adicionales en los movimientos actuales."
      );
    } catch (err) {
      toast.error("Error al guardar reglas", err instanceof Error ? err.message : String(err));
    } finally {
      setSavingRules(false);
    }
  };

  const barSummaryData = useMemo(() => {
    if (summary.porMes.length > 1) return summary.porMes;
    return [
      {
        month: selectedMonth !== "ALL" ? selectedMonth : summary.porMes[0]?.month || "Periodo",
        Ingresos: summary.ingresos,
        "Gastos Reales": summary.gastosReales,
        Inversiones: summary.inversiones,
        "Caja Libre": summary.flujoCajaNeto,
      },
    ];
  }, [summary, selectedMonth]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Día a Día & Flujo de Caja Real"
        description="Importa tu CSV, concilia contra lo ya registrado y separa automáticamente Inversiones de Gastos Reales"
      >
        <Button variant="outline" size="sm" onClick={() => setNewTxOpen(true)}>
          <Plus className="h-4 w-4" />
          Nuevo
        </Button>
        <Button size="sm" onClick={() => setActiveTab("importar")}>
          <Upload className="h-4 w-4" />
          Importar / Conciliar CSV
        </Button>
      </PageHeader>

      {loadError && (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="py-3.5 flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
              <div className="text-xs space-y-1">
                <p className="font-semibold text-destructive">
                  No se pudieron leer los movimientos desde Firestore
                </p>
                <p className="text-muted-foreground font-mono break-all">{loadError}</p>
                <p className="text-muted-foreground">
                  Si ves <code className="text-foreground">Missing or insufficient permissions</code>, publica las reglas de <code className="text-foreground">web/firestore.rules</code> en Firebase Console → Firestore Database → Reglas (para habilitar lectura en <code className="text-foreground">transacciones_meses</code> y <code className="text-foreground">config</code>).
                </p>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={onReload}>
              <RefreshCw className="h-3.5 w-3.5" />
              Reintentar
            </Button>
          </CardContent>
        </Card>
      )}

      {tableMissing && (
        <Card className="border-warning/40 bg-warning/5">
          <CardContent className="py-3.5 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-warning shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <p className="font-semibold text-foreground">
                Firestore aún no está configurado en este entorno
              </p>
              <p className="text-muted-foreground">
                Configura las variables de Firebase (`NEXT_PUBLIC_FIREBASE_*`) en <code className="text-foreground">web/.env.local</code> y aplica <code className="text-foreground">web/firestore.rules</code>.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Period & Tax Filter Bar */}
      <Card>
        <CardContent className="py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <Select
              value={selectedYear}
              onValueChange={(v) => {
                setSelectedYear(v);
                setSelectedMonth("ALL");
              }}
            >
              <SelectTrigger className="h-8 w-32 text-xs">
                <SelectValue placeholder="Año" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todos los años</SelectItem>
                {availableYears.map((y) => (
                  <SelectItem key={y} value={y}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={selectedMonth} onValueChange={setSelectedMonth}>
              <SelectTrigger className="h-8 w-36 text-xs">
                <SelectValue placeholder="Mes" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todos los meses</SelectItem>
                {availableMonths.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Badge variant="outline" className="text-xs">
              {periodTx.length} movimientos
            </Badge>

            {availableMonths.length > 0 && (
              <div className="flex items-center gap-1 ml-1">
                <Button
                  type="button"
                  size="sm"
                  variant={selectedMonth === availableMonths[0] ? "default" : "ghost"}
                  className="h-7 px-2 text-[11px]"
                  onClick={() => {
                    setSelectedYear(availableMonths[0].slice(0, 4));
                    setSelectedMonth(availableMonths[0]);
                  }}
                >
                  Último ({availableMonths[0]})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={selectedYear === availableYears[0] && selectedMonth === "ALL" ? "default" : "ghost"}
                  className="h-7 px-2 text-[11px]"
                  onClick={() => {
                    setSelectedYear(availableYears[0]);
                    setSelectedMonth("ALL");
                  }}
                >
                  Año {availableYears[0]}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={selectedYear === "ALL" && selectedMonth === "ALL" ? "default" : "ghost"}
                  className="h-7 px-2 text-[11px]"
                  onClick={() => {
                    setSelectedYear("ALL");
                    setSelectedMonth("ALL");
                  }}
                >
                  Todo
                </Button>
              </div>
            )}
          </div>

          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
            <input
              type="checkbox"
              checked={excluirImpuestos}
              onChange={(e) => setExcluirImpuestos(e.target.checked)}
              className="h-3.5 w-3.5 accent-primary"
            />
            Excluir Impuestos de planilla ({formatCurrency(summary.impuestos)})
          </label>
        </CardContent>
      </Card>

      {/* Banner: Explicación de Separación Inversiones vs Gastos */}
      {summary.inversiones > 0 && (
        <Card className="border-l-4 border-l-violet-400 bg-violet-500/5">
          <CardContent className="py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Sparkles className="h-5 w-5 text-violet-400 shrink-0" />
              <div className="text-xs sm:text-sm">
                <span className="text-muted-foreground">Tu app reportaba </span>
                <span className="font-semibold text-foreground tabular-nums">
                  {formatCurrency(summary.gastosBrutosApp)}
                </span>
                <span className="text-muted-foreground"> en gastos. Al separar </span>
                <span className="font-semibold text-violet-400 tabular-nums">
                  {formatCurrency(summary.inversiones)}
                </span>
                <span className="text-muted-foreground"> de inversiones, tus </span>
                <span className="font-semibold text-destructive tabular-nums">
                  Gastos Reales son {formatCurrency(summary.gastosReales)}
                </span>
                <span className="text-muted-foreground">.</span>
              </div>
            </div>
            <Badge variant="secondary" className="text-violet-300 bg-violet-500/15">
              Tasa de Inversión: {summary.tasaInversion.toFixed(1)}%
            </Badge>
          </CardContent>
        </Card>
      )}

      {/* 5 Core KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <StatCard
          label="Ingresos Reales"
          value={formatCurrency(summary.ingresos)}
          valueClassName="text-positive"
        />
        <StatCard
          label="Gastos Reales"
          value={formatCurrency(summary.gastosReales)}
          subValue={excluirImpuestos ? "sin impuestos ni inv." : "sin inversiones"}
          valueClassName="text-destructive"
        />
        <StatCard
          label="Inversiones"
          value={formatCurrency(summary.inversiones)}
          subValue={`${summary.tasaInversion.toFixed(1)}% de ingresos`}
          valueClassName="text-violet-400"
        />
        <StatCard
          label="Excedente Real"
          value={formatCurrency(summary.excedenteOperativo)}
          subValue={`Ahorro real: ${summary.tasaAhorroReal.toFixed(1)}%`}
          valueClassName={summary.excedenteOperativo >= 0 ? "text-primary" : "text-destructive"}
        />
        <StatCard
          label="Caja Libre Neta"
          value={formatCurrency(summary.flujoCajaNeto)}
          subValue="Ingresos - Gastos - Inv."
          valueClassName={summary.flujoCajaNeto >= 0 ? "text-sky-400" : "text-destructive"}
        />
      </div>

      {/* Main Tabs (con pestaña dedicada y visible de Importar & Conciliar) */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="flex-wrap h-auto gap-1">
          <TabsTrigger value="resumen">Flujo Real</TabsTrigger>
          <TabsTrigger value="importar" className="gap-1.5">
            <Upload className="h-3.5 w-3.5" />
            Importar &amp; Conciliar
          </TabsTrigger>
          <TabsTrigger value="movimientos">
            Movimientos
            <Badge variant="secondary" className="ml-1.5 text-[10px] h-4 px-1.5">
              {periodTx.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="reglas">
            Reglas de Separación
            <Badge variant="secondary" className="ml-1.5 text-[10px] h-4 px-1.5">
              {reglas.filter((r) => r.activa).length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="transferencias">
            Transferencias
            <Badge variant="secondary" className="ml-1.5 text-[10px] h-4 px-1.5">
              {transferencias.length}
            </Badge>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: RESUMEN FLUJO REAL */}
        <TabsContent value="resumen" className="space-y-4">
          {periodTx.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center space-y-3">
                <FileSpreadsheet className="h-10 w-10 text-muted-foreground mx-auto opacity-60" />
                <p className="text-sm font-medium">Aún no has cargado movimientos del día a día</p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Ve a la pestaña <strong>Importar &amp; Conciliar</strong> para subir o pegar el CSV de tu app de gastos.
                </p>
                <Button size="sm" onClick={() => setActiveTab("importar")}>
                  <Upload className="h-4 w-4" />
                  Ir a Importar &amp; Conciliar
                </Button>
              </CardContent>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader>
                  <CardTitle>Flujo de Caja Real — Ingresos vs Gastos Reales vs Inversiones</CardTitle>
                  <CardDescription>
                    Las inversiones se muestran separadas de los gastos operativos
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={barSummaryData} margin={{ top: 5, right: 15, left: 10, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(222 25% 14%)" vertical={false} />
                      <XAxis dataKey="month" tick={{ fontSize: 11, fill: "hsl(215 20% 55%)" }} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: "hsl(215 20% 55%)" }} tickLine={false} axisLine={false} tickFormatter={(v) => `${(v / 1000).toFixed(1)}k`} />
                      <Tooltip content={<ChartTooltip />} />
                      <Legend wrapperStyle={{ fontSize: "12px" }} iconType="circle" iconSize={8} />
                      <Bar dataKey="Ingresos" fill="#34d399" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="Gastos Reales" fill="#f87171" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="Inversiones" fill="#a78bfa" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="Caja Libre" fill="#38bdf8" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Gastos Reales por Categoría</CardTitle>
                    <CardDescription>Consumo real sin mezclar aportes de inversión</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ResponsiveContainer width="100%" height={Math.max(240, summary.porCategoriaGasto.length * 30)}>
                      <BarChart
                        data={summary.porCategoriaGasto}
                        layout="vertical"
                        margin={{ top: 5, right: 20, left: 100, bottom: 5 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(222 25% 14%)" horizontal={false} />
                        <XAxis type="number" tick={{ fontSize: 11, fill: "hsl(215 20% 55%)" }} tickLine={false} axisLine={false} />
                        <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: "hsl(215 20% 55%)" }} tickLine={false} axisLine={false} width={96} />
                        <Tooltip formatter={(v) => formatCurrency(Number(v))} />
                        <Bar dataKey="value" name="Gasto Real" radius={[0, 4, 4, 0]}>
                          {summary.porCategoriaGasto.map((_, i) => (
                            <Cell key={i} fill={CAT_COLORS[i % CAT_COLORS.length]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Inversiones Separadas de Gastos</CardTitle>
                    <CardDescription>
                      Total reclasificado: <span className="text-violet-400 font-semibold">{formatCurrency(summary.inversiones)}</span>
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {summary.porSubcategoriaInversion.length === 0 ? (
                      <p className="text-sm text-muted-foreground py-8 text-center">
                        No hay inversiones clasificadas en este periodo. Revisa la pestaña <strong>Reglas de Separación</strong>.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {summary.porSubcategoriaInversion.map((item) => {
                          const pct = summary.inversiones > 0 ? (item.value / summary.inversiones) * 100 : 0;
                          return (
                            <div key={item.name} className="space-y-1">
                              <div className="flex items-center justify-between text-sm">
                                <span className="font-medium truncate">
                                  {item.name}
                                  <span className="text-xs text-muted-foreground ml-1.5">({item.count})</span>
                                </span>
                                <span className="tabular-nums font-semibold text-violet-400">
                                  {formatCurrency(item.value)}
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-secondary overflow-hidden">
                                <div className="h-full rounded-full bg-violet-400" style={{ width: `${Math.max(2, pct)}%` }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </TabsContent>

        {/* TAB 2: IMPORTAR & CONCILIAR */}
        <TabsContent value="importar" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <GitCompareArrows className="h-5 w-5 text-primary" />
                Importar y Conciliar CSV del App de Gastos
              </CardTitle>
              <CardDescription>
                Sube el archivo completo (con Gastos, Ingresos, Budget y Transferencias). Antes de guardar, comparamos fila por fila contra los{" "}
                <strong className="text-foreground">{transacciones.length}</strong> movimientos ya guardados para evitar duplicados y proteger tus reclasificaciones manuales.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv,text/plain"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <Button variant="default" size="sm" onClick={() => fileInputRef.current?.click()}>
                  <Upload className="h-4 w-4" />
                  Seleccionar archivo .CSV
                </Button>
                {fileName && <Badge variant="secondary">{fileName}</Badge>}
                {csvText && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setCsvText("");
                      setFileName("");
                    }}
                  >
                    Limpiar
                  </Button>
                )}
                <span className="text-xs text-muted-foreground">
                  o pega el contenido del CSV directamente abajo
                </span>
              </div>

              <Textarea
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder={`Fecha,Categoría,SubCategoría,Total Gasto,Cuenta,Beneficiario,Notas,Device\n2026-12-04,"Inversion","Jubilación Profuturo","   4121.28","BAC","","","1204"...`}
                className="font-mono text-xs h-44"
              />

              {/* Panel de Conciliación Previa */}
              {parsedPreview && reconciliation && (
                <div className="space-y-4 pt-2 border-t border-border">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">
                        Resultado de Conciliación ({parsedPreview.stats.fechaMin} → {parsedPreview.stats.fechaMax})
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {parsedPreview.transacciones.length} filas detectadas en el CSV comparadas contra {transacciones.length} existentes
                      </p>
                    </div>
                  </div>

                  {/* 3 Tarjetas de Conciliación */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-xl border border-positive/30 bg-positive/5 p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-positive">Nuevos (se agregarán)</span>
                        <CheckCircle2 className="h-4 w-4 text-positive" />
                      </div>
                      <p className="text-2xl font-bold tabular-nums mt-1">{reconciliation.nuevos.length}</p>
                      <p className="text-[11px] text-muted-foreground mt-1">
                        {reconciliation.resumenNuevos.ingresos} ingresos · {reconciliation.resumenNuevos.gastosReales} gastos reales ·{" "}
                        <span className="text-violet-400">{reconciliation.resumenNuevos.inversiones} inversiones</span> · {reconciliation.resumenNuevos.transferencias} transf.
                      </p>
                    </div>

                    <div className="rounded-xl border border-border bg-accent/20 p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-muted-foreground">Ya existentes (omitidos)</span>
                        <Badge variant="outline" className="text-[10px]">Protegidos</Badge>
                      </div>
                      <p className="text-2xl font-bold tabular-nums mt-1">{reconciliation.exactos.length}</p>
                      <p className="text-[11px] text-muted-foreground mt-1">
                        Coincidencia exacta. No se duplican ni se sobrescriben tus ediciones manuales.
                      </p>
                    </div>

                    <div
                      className={cn(
                        "rounded-xl border p-3.5",
                        reconciliation.conflictos.length > 0
                          ? "border-warning/40 bg-warning/5"
                          : "border-border bg-accent/10"
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className={cn("text-xs font-medium", reconciliation.conflictos.length > 0 ? "text-warning" : "text-muted-foreground")}>
                          Posibles coincidencias / cambios
                        </span>
                        {reconciliation.conflictos.length > 0 && <AlertTriangle className="h-4 w-4 text-warning" />}
                      </div>
                      <p className="text-2xl font-bold tabular-nums mt-1">{reconciliation.conflictos.length}</p>
                      <p className="text-[11px] text-muted-foreground mt-1">
                        Misma fecha y monto pero distinto detalle (ej. editado en el app o cargado a mano).
                      </p>
                    </div>
                  </div>

                  {/* Desglose financiero de los Nuevos */}
                  {reconciliation.nuevos.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                      <div className="p-2.5 rounded-lg bg-card border border-border">
                        <span className="text-muted-foreground">Ingresos nuevos: </span>
                        <strong className="text-positive tabular-nums">
                          {formatCurrency(reconciliation.resumenNuevos.montoIngresos)}
                        </strong>
                      </div>
                      <div className="p-2.5 rounded-lg bg-card border border-border">
                        <span className="text-muted-foreground">Gastos reales nuevos: </span>
                        <strong className="text-destructive tabular-nums">
                          {formatCurrency(reconciliation.resumenNuevos.montoGastosReales)}
                        </strong>
                      </div>
                      <div className="p-2.5 rounded-lg bg-card border border-violet-500/30">
                        <span className="text-violet-300">Inversiones separadas: </span>
                        <strong className="text-violet-400 tabular-nums">
                          {formatCurrency(reconciliation.resumenNuevos.montoInversiones)}
                        </strong>
                      </div>
                    </div>
                  )}

                  {/* Tabla interactiva de Conflictos si existen */}
                  {reconciliation.conflictos.length > 0 && (
                    <div className="rounded-xl border border-warning/30 overflow-hidden">
                      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-warning/10 border-b border-warning/20">
                        <p className="text-xs font-semibold text-warning">
                          Revisa estas {reconciliation.conflictos.length} coincidencias (misma fecha y monto)
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          <Button type="button" variant="outline" size="sm" className="h-7 text-[11px]" onClick={() => setAllConflicts("skip")}>
                            Omitir todos
                          </Button>
                          <Button type="button" variant="outline" size="sm" className="h-7 text-[11px]" onClick={() => setAllConflicts("replace")}>
                            Reemplazar todos con CSV
                          </Button>
                          <Button type="button" variant="outline" size="sm" className="h-7 text-[11px]" onClick={() => setAllConflicts("insert")}>
                            Insertar todos como nuevos
                          </Button>
                        </div>
                      </div>
                      <div className="overflow-x-auto max-h-[300px]">
                        <table className="w-full text-xs">
                          <thead className="sticky top-0 bg-card border-b border-border">
                            <tr>
                              <th className="px-3 py-2 text-left text-muted-foreground">Fecha / Monto</th>
                              <th className="px-3 py-2 text-left text-muted-foreground">Existente en Dashboard</th>
                              <th className="px-3 py-2 text-left text-muted-foreground">Entrante en CSV</th>
                              <th className="px-3 py-2 text-left text-muted-foreground">Acción</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/40">
                            {reconciliation.conflictos.slice(0, 50).map((c) => (
                              <tr key={c.key} className="hover:bg-accent/20">
                                <td className="px-3 py-2 whitespace-nowrap">
                                  <p className="font-medium">{c.incoming.fecha}</p>
                                  <p className="tabular-nums font-semibold text-foreground">{formatCurrency(c.incoming.monto)}</p>
                                  <p className="text-[10px] text-warning">{c.razon}</p>
                                </td>
                                <td className="px-3 py-2">
                                  <p className="font-medium">{c.existing.categoria} · {c.existing.subcategoria || "—"}</p>
                                  <p className="text-[11px] text-muted-foreground">{c.existing.cuenta || "Sin cuenta"} {c.existing.notas ? `· ${c.existing.notas}` : ""}</p>
                                </td>
                                <td className="px-3 py-2">
                                  <p className="font-medium">{c.incoming.categoria} · {c.incoming.subcategoria || "—"}</p>
                                  <p className="text-[11px] text-muted-foreground">{c.incoming.cuenta || "Sin cuenta"} {c.incoming.notas ? `· ${c.incoming.notas}` : ""}</p>
                                </td>
                                <td className="px-3 py-2">
                                  <Select
                                    value={conflictDecisions[c.key] || "skip"}
                                    onValueChange={(v) =>
                                      setConflictDecisions((prev) => ({
                                        ...prev,
                                        [c.key]: v as ConflictResolution,
                                      }))
                                    }
                                  >
                                    <SelectTrigger className="h-7 w-40 text-[11px]">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="skip">Omitir (conservar actual)</SelectItem>
                                      <SelectItem value="replace">Reemplazar con CSV</SelectItem>
                                      <SelectItem value="insert">Insertar como nuevo</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Botón final de aplicar conciliación */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <p className="text-xs text-muted-foreground">
                      Resumen a aplicar:{" "}
                      <strong className="text-positive">{applyPlanCounts.toInsert} nuevos</strong> ·{" "}
                      <strong className="text-warning">{applyPlanCounts.toReplace} reemplazados</strong> ·{" "}
                      <strong className="text-foreground">{applyPlanCounts.toSkip} omitidos</strong>
                    </p>
                    <Button
                      onClick={handleConfirmImport}
                      disabled={importing || (applyPlanCounts.toInsert === 0 && applyPlanCounts.toReplace === 0)}
                    >
                      <Save className="h-4 w-4" />
                      {importing
                        ? "Conciliando y guardando..."
                        : `Aplicar Conciliación (${applyPlanCounts.toInsert + applyPlanCounts.toReplace} cambios)`}
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: MOVIMIENTOS */}
        <TabsContent value="movimientos" className="space-y-4">
          <Card>
            <CardContent className="py-3 flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
                <Input
                  placeholder="Buscar por categoría, subcategoría, cuenta o nota..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <Select value={filterTipo} onValueChange={setFilterTipo}>
                <SelectTrigger className="h-8 w-40 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todos los tipos</SelectItem>
                  <SelectItem value="gasto">Gasto Real</SelectItem>
                  <SelectItem value="inversion">Inversión</SelectItem>
                  <SelectItem value="ingreso">Ingreso</SelectItem>
                  <SelectItem value="transferencia">Transferencia</SelectItem>
                </SelectContent>
              </Select>
              <Select value={filterCat} onValueChange={setFilterCat}>
                <SelectTrigger className="h-8 w-44 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todas las categorías</SelectItem>
                  {categoriesInPeriod.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="px-3 py-2.5 text-left font-medium text-muted-foreground">Fecha</th>
                      <th className="px-3 py-2.5 text-left font-medium text-muted-foreground">Clasificación Real</th>
                      <th className="px-3 py-2.5 text-left font-medium text-muted-foreground">Categoría / Subcategoría</th>
                      <th className="px-3 py-2.5 text-left font-medium text-muted-foreground">Cuenta</th>
                      <th className="px-3 py-2.5 text-left font-medium text-muted-foreground">Notas</th>
                      <th className="px-3 py-2.5 text-right font-medium text-muted-foreground">Monto</th>
                      <th className="w-8" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {filteredMovements.slice(0, visibleLimit).map((t) => (
                      <tr key={t.id} className="hover:bg-accent/30 transition-colors">
                        <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">{t.fecha}</td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <Select
                            value={t.tipo_real}
                            onValueChange={(v) => handleReclassify(t, v as TipoReal)}
                          >
                            <SelectTrigger className="h-7 w-32 text-[11px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="gasto">Gasto Real</SelectItem>
                              <SelectItem value="inversion">Inversión</SelectItem>
                              <SelectItem value="ingreso">Ingreso</SelectItem>
                              <SelectItem value="transferencia">Transferencia</SelectItem>
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="px-3 py-2">
                          <p className="font-medium text-foreground">{t.categoria}</p>
                          {t.subcategoria && (
                            <p className="text-[11px] text-muted-foreground">{t.subcategoria}</p>
                          )}
                        </td>
                        <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">
                          {t.cuenta || "—"}
                        </td>
                        <td className="px-3 py-2 text-muted-foreground max-w-[180px] truncate" title={t.notas}>
                          {t.notas || "—"}
                        </td>
                        <td
                          className={cn(
                            "px-3 py-2 text-right font-semibold tabular-nums whitespace-nowrap",
                            t.tipo_real === "ingreso" && "text-positive",
                            t.tipo_real === "gasto" && (t.monto < 0 ? "text-positive" : "text-destructive"),
                            t.tipo_real === "inversion" && "text-violet-400",
                            t.tipo_real === "transferencia" && "text-muted-foreground"
                          )}
                        >
                          {formatCurrency(t.monto)}
                        </td>
                        <td className="px-2 py-2">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setDeleteTxId(t.id)}
                            className="hover:text-destructive"
                            aria-label="Eliminar movimiento"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {filteredMovements.length > visibleLimit && (
                <div className="p-3 text-center border-t border-border">
                  <Button variant="outline" size="sm" onClick={() => setVisibleLimit((n) => n + 100)}>
                    Mostrar más ({filteredMovements.length - visibleLimit} restantes)
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 4: REGLAS DE SEPARACIÓN */}
        <TabsContent value="reglas" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>Reglas de Separación Automática (Gastos vs Inversiones)</CardTitle>
                  <CardDescription>
                    Cuando importes tu CSV del app de gastos, estas reglas reclasifican automáticamente las inversiones fuera de tus gastos reales.
                  </CardDescription>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={addRule}>
                    <Plus className="h-3.5 w-3.5" />
                    Agregar Regla
                  </Button>
                  <Button size="sm" onClick={handleSaveAndApplyRules} disabled={savingRules}>
                    <RefreshCw className={`h-3.5 w-3.5 ${savingRules ? "animate-spin" : ""}`} />
                    {savingRules ? "Aplicando..." : "Guardar y Re-aplicar"}
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {reglas.map((r) => (
                <div
                  key={r.id}
                  className={cn(
                    "grid grid-cols-1 md:grid-cols-12 gap-2.5 p-3 rounded-lg border border-border items-center",
                    !r.activa && "opacity-50"
                  )}
                >
                  <div className="md:col-span-3">
                    <Label className="text-[10px] text-muted-foreground">Nombre</Label>
                    <Input
                      value={r.nombre}
                      onChange={(e) => updateRule(r.id, { nombre: e.target.value })}
                      className="h-8 text-xs mt-0.5"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <Label className="text-[10px] text-muted-foreground">Campo</Label>
                    <Select
                      value={r.campo}
                      onValueChange={(v) => updateRule(r.id, { campo: v as ReglaCampo })}
                    >
                      <SelectTrigger className="h-8 text-xs mt-0.5">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="categoria">Categoría</SelectItem>
                        <SelectItem value="subcategoria">SubCategoría</SelectItem>
                        <SelectItem value="cuenta">Cuenta</SelectItem>
                        <SelectItem value="notas">Notas</SelectItem>
                        <SelectItem value="beneficiario">Beneficiario</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="md:col-span-2">
                    <Label className="text-[10px] text-muted-foreground">Condición</Label>
                    <Select
                      value={r.operador}
                      onValueChange={(v) => updateRule(r.id, { operador: v as ReglaOperador })}
                    >
                      <SelectTrigger className="h-8 text-xs mt-0.5">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="equals">Es igual a</SelectItem>
                        <SelectItem value="contains">Contiene</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="md:col-span-2">
                    <Label className="text-[10px] text-muted-foreground">Patrón</Label>
                    <Input
                      value={r.patron}
                      onChange={(e) => updateRule(r.id, { patron: e.target.value })}
                      placeholder="ej. Inversion"
                      className="h-8 text-xs mt-0.5"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <Label className="text-[10px] text-muted-foreground">Clasificar como</Label>
                    <Select
                      value={r.tipo_destino}
                      onValueChange={(v) =>
                        updateRule(r.id, { tipo_destino: v as ReglaClasificacion["tipo_destino"] })
                      }
                    >
                      <SelectTrigger className="h-8 text-xs mt-0.5">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="inversion">Inversión</SelectItem>
                        <SelectItem value="gasto">Gasto Real</SelectItem>
                        <SelectItem value="transferencia">Transferencia</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="md:col-span-1 flex items-center justify-end gap-1.5 pt-4 md:pt-3">
                    <input
                      type="checkbox"
                      checked={r.activa}
                      onChange={(e) => updateRule(r.id, { activa: e.target.checked })}
                      className="h-4 w-4 accent-primary cursor-pointer"
                      title="Activar/Desactivar regla"
                    />
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => deleteRule(r.id)}
                      className="hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 5: TRANSFERENCIAS */}
        <TabsContent value="transferencias">
          <Card>
            <CardHeader>
              <CardTitle>Transferencias Entre Cuentas ({transferencias.length})</CardTitle>
              <CardDescription>
                Excluidas de Gastos Reales para evitar doble conteo (total movido: {formatCurrency(summary.transferencias)})
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Fecha</th>
                      <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Movimiento</th>
                      <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Notas</th>
                      <th className="px-4 py-2.5 text-right font-medium text-muted-foreground">Monto</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {transferencias.map((t) => (
                      <tr key={t.id} className="hover:bg-accent/30">
                        <td className="px-4 py-2 text-muted-foreground whitespace-nowrap">{t.fecha}</td>
                        <td className="px-4 py-2">
                          <span className="font-medium">{t.cuenta}</span>
                          <ArrowRight className="inline h-3 w-3 mx-1.5 text-muted-foreground" />
                          <span className="font-medium text-sky-400">{t.cuenta_destino || "—"}</span>
                        </td>
                        <td className="px-4 py-2 text-muted-foreground">{t.notas || "—"}</td>
                        <td className="px-4 py-2 text-right tabular-nums font-medium">{formatCurrency(t.monto)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* DIALOG: NUEVO MOVIMIENTO MANUAL */}
      <Dialog open={newTxOpen} onOpenChange={setNewTxOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Nuevo Movimiento</DialogTitle>
            <DialogDescription>Registra un gasto real, inversión o ingreso directamente</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 mt-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Fecha</Label>
                <Input type="date" value={newTx.fecha} onChange={(e) => setNewTx((p) => ({ ...p, fecha: e.target.value }))} className="h-8 mt-1" />
              </div>
              <div>
                <Label className="text-xs">Tipo Real</Label>
                <Select value={newTx.tipo_real} onValueChange={(v) => setNewTx((p) => ({ ...p, tipo_real: v as TipoReal }))}>
                  <SelectTrigger className="h-8 mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="gasto">Gasto Real</SelectItem>
                    <SelectItem value="inversion">Inversión</SelectItem>
                    <SelectItem value="ingreso">Ingreso</SelectItem>
                    <SelectItem value="transferencia">Transferencia</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Categoría</Label>
                <Input value={newTx.categoria} onChange={(e) => setNewTx((p) => ({ ...p, categoria: e.target.value }))} className="h-8 mt-1" placeholder="ej. Alimentos / Inversion" />
              </div>
              <div>
                <Label className="text-xs">SubCategoría</Label>
                <Input value={newTx.subcategoria} onChange={(e) => setNewTx((p) => ({ ...p, subcategoria: e.target.value }))} className="h-8 mt-1" placeholder="ej. Profuturo" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Monto (B/.)</Label>
                <Input type="number" inputMode="decimal" step="0.01" value={newTx.monto} onChange={(e) => setNewTx((p) => ({ ...p, monto: e.target.value }))} className="h-8 mt-1 tabular-nums" />
              </div>
              <div>
                <Label className="text-xs">Cuenta</Label>
                <Input value={newTx.cuenta} onChange={(e) => setNewTx((p) => ({ ...p, cuenta: e.target.value }))} className="h-8 mt-1" placeholder="ej. BAC SmartCash" />
              </div>
            </div>
            <div>
              <Label className="text-xs">Notas</Label>
              <Input value={newTx.notas} onChange={(e) => setNewTx((p) => ({ ...p, notas: e.target.value }))} className="h-8 mt-1" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => setNewTxOpen(false)}>Cancelar</Button>
              <Button onClick={handleAddManualTx}>Guardar</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTxId)}
        onOpenChange={(open) => !open && setDeleteTxId(null)}
        title="Eliminar movimiento"
        description="¿Seguro que deseas eliminar este movimiento del flujo de caja real?"
        confirmLabel="Eliminar"
        onConfirm={handleDeleteTx}
      />
    </div>
  );
}
