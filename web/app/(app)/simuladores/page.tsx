"use client";

import { useState, useMemo, useEffect } from "react";
import { getCuentas } from "@/lib/data";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";
import { Plus, Trash2, RefreshCw } from "lucide-react";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend, BarChart, Bar,
} from "recharts";

interface DebtItem {
  id: string;
  name: string;
  balance: number;
  rate: number;
  minPayment: number;
}

function YearTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ name: string; value: number; color: string }>;
  label?: string | number;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border bg-popover p-3 shadow-xl">
      <p className="text-xs font-medium text-muted-foreground mb-2">Año {label}</p>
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

function GenericTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ name: string; value: number; color: string }>;
  label?: string | number;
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

function InteresCompuesto() {
  const [initialInvestment, setInitialInvestment] = useState(10000);
  const [monthlyContribution, setMonthlyContribution] = useState(500);
  const [annualReturn, setAnnualReturn] = useState(8);
  const [years, setYears] = useState(15);

  const data = useMemo(() => {
    let balance = initialInvestment;
    let totalInvested = initialInvestment;
    const r = annualReturn / 100 / 12;

    const result = [
      {
        year: 0,
        "Total Invertido": totalInvested,
        "Interés Ganado": 0,
        balance,
      },
    ];

    for (let y = 1; y <= years; y++) {
      for (let m = 1; m <= 12; m++) {
        balance = balance * (1 + r) + monthlyContribution;
        totalInvested += monthlyContribution;
      }
      result.push({
        year: y,
        "Total Invertido": Math.round(totalInvested),
        "Interés Ganado": Math.round(balance - totalInvested),
        balance: Math.round(balance),
      });
    }

    return result;
  }, [initialInvestment, monthlyContribution, annualReturn, years]);

  const finalBalance = data[data.length - 1].balance;
  const finalInvested = data[data.length - 1]["Total Invertido"];
  const finalInterest = finalBalance - finalInvested;

  return (
    <div className="grid lg:grid-cols-3 gap-6">
      <Card className="lg:col-span-1">
        <CardHeader>
          <CardTitle>Variables</CardTitle>
          <CardDescription>Ajusta los aportes y rendimientos esperados</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label>Inversión Inicial (B/.)</Label>
            <Input type="number" value={initialInvestment} onChange={(e) => setInitialInvestment(Number(e.target.value) || 0)} className="mt-1" />
            <input type="range" min="0" max="100000" step="1000" value={Math.min(100000, initialInvestment)} onChange={(e) => setInitialInvestment(Number(e.target.value))} className="w-full mt-2 accent-primary" />
          </div>
          <div>
            <Label>Aporte Mensual (B/.)</Label>
            <Input type="number" value={monthlyContribution} onChange={(e) => setMonthlyContribution(Number(e.target.value) || 0)} className="mt-1" />
            <input type="range" min="0" max="5000" step="50" value={Math.min(5000, monthlyContribution)} onChange={(e) => setMonthlyContribution(Number(e.target.value))} className="w-full mt-2 accent-primary" />
          </div>
          <div>
            <Label>Retorno Anual Estimado (%)</Label>
            <Input type="number" step="0.5" value={annualReturn} onChange={(e) => setAnnualReturn(Number(e.target.value) || 0)} className="mt-1" />
            <input type="range" min="1" max="20" step="0.5" value={Math.min(20, annualReturn)} onChange={(e) => setAnnualReturn(Number(e.target.value))} className="w-full mt-2 accent-primary" />
          </div>
          <div>
            <Label>Años a Invertir</Label>
            <Input type="number" value={years} onChange={(e) => setYears(Math.max(1, Number(e.target.value) || 1))} className="mt-1" />
            <input type="range" min="1" max="40" step="1" value={Math.min(40, years)} onChange={(e) => setYears(Number(e.target.value))} className="w-full mt-2 accent-primary" />
          </div>
        </CardContent>
      </Card>

      <Card className="lg:col-span-2 flex flex-col">
        <CardHeader className="pb-2">
          <CardTitle>Proyección del Portafolio</CardTitle>
          <div className="flex flex-wrap gap-6 pt-2">
            <div>
              <p className="text-xs text-muted-foreground">Balance Final</p>
              <p className="text-2xl font-bold text-primary tabular-nums">{formatCurrency(finalBalance)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Aportes Propios</p>
              <p className="text-xl font-semibold text-muted-foreground tabular-nums">{formatCurrency(finalInvested)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Interés Compuesto</p>
              <p className="text-xl font-semibold text-positive tabular-nums">{formatCurrency(finalInterest)}</p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex-1 min-h-[350px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="colorInvested" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="colorInterest" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.8} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.1} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(222 25% 14%)" />
              <XAxis dataKey="year" tick={{ fontSize: 12, fill: "hsl(215 20% 55%)" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12, fill: "hsl(215 20% 55%)" }} axisLine={false} tickLine={false} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
              <Tooltip content={<YearTooltip />} />
              <Legend verticalAlign="top" height={36} />
              <Area type="monotone" dataKey="Total Invertido" stackId="1" stroke="#3b82f6" fillOpacity={1} fill="url(#colorInvested)" />
              <Area type="monotone" dataKey="Interés Ganado" stackId="1" stroke="#10b981" fillOpacity={1} fill="url(#colorInterest)" />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  );
}

const DEFAULT_DEBTS: DebtItem[] = [
  { id: "d1", name: "Tarjeta de Crédito", balance: 4500, rate: 18, minPayment: 150 },
  { id: "d2", name: "Préstamo Auto", balance: 12000, rate: 8, minPayment: 300 },
];

function EstrategiaDeuda() {
  const [debts, setDebts] = useState<DebtItem[]>(DEFAULT_DEBTS);
  const [extraPayment, setExtraPayment] = useState(250);
  const [strategy, setStrategy] = useState<"avalancha" | "bola">("avalancha");
  const [loadingReal, setLoadingReal] = useState(false);

  const loadFromAccounts = async () => {
    setLoadingReal(true);
    try {
      const cuentas = await getCuentas();
      const realDebts: DebtItem[] = cuentas
        .filter((c) => c.Incluir && (c.Categoria === "Deuda" || c.Categoria === "Prestamo") && c.Ultimo_Valor > 0)
        .map((c, idx) => ({
          id: `real-${idx}`,
          name: c.Nombre_Cuenta,
          balance: Math.round(c.Ultimo_Valor * 100) / 100,
          rate: c.Categoria === "Deuda" ? 20 : 5.5,
          minPayment: Math.max(50, Math.round(c.Ultimo_Valor * (c.Categoria === "Deuda" ? 0.04 : 0.008))),
        }));
      if (realDebts.length > 0) {
        setDebts(realDebts);
      }
    } catch (e) {
      console.error("Error cargando deudas reales:", e);
    } finally {
      setLoadingReal(false);
    }
  };

  useEffect(() => {
    loadFromAccounts();
  }, []);

  const simulatePayoff = (extra: number, mode: "avalancha" | "bola") => {
    let months = 0;
    const currentDebts = debts
      .filter((d) => d.balance > 0)
      .map((d) => ({ ...d }));

    if (mode === "avalancha") {
      currentDebts.sort((a, b) => b.rate - a.rate);
    } else {
      currentDebts.sort((a, b) => a.balance - b.balance);
    }

    let totalInterestPaid = 0;
    let guard = 0;

    while (currentDebts.reduce((acc, d) => acc + d.balance, 0) > 0.01 && guard < 600) {
      guard++;
      months++;
      let extraAvailable = extra;

      for (let i = 0; i < currentDebts.length; i++) {
        if (currentDebts[i].balance <= 0) continue;
        const interest = currentDebts[i].balance * (currentDebts[i].rate / 100 / 12);
        totalInterestPaid += interest;
        currentDebts[i].balance += interest;

        const minP = Math.max(currentDebts[i].minPayment, interest + 1);
        const payment = Math.min(minP, currentDebts[i].balance);
        currentDebts[i].balance -= payment;

        if (minP > payment) {
          extraAvailable += minP - payment;
        }
      }

      for (let i = 0; i < currentDebts.length; i++) {
        if (extraAvailable <= 0) break;
        if (currentDebts[i].balance > 0) {
          const payment = Math.min(extraAvailable, currentDebts[i].balance);
          currentDebts[i].balance -= payment;
          extraAvailable -= payment;
        }
      }
    }
    return { months, totalInterestPaid };
  };

  const baseResult = useMemo(() => simulatePayoff(0, strategy), [debts, strategy]);
  const extraResult = useMemo(() => simulatePayoff(extraPayment, strategy), [debts, extraPayment, strategy]);

  const monthsSaved = Math.max(0, baseResult.months - extraResult.months);
  const interestSaved = Math.max(0, baseResult.totalInterestPaid - extraResult.totalInterestPaid);

  const data = [
    { name: "Sin Aporte Extra", "Intereses Pagados": Math.round(baseResult.totalInterestPaid) },
    { name: "Con Aporte Extra", "Intereses Pagados": Math.round(extraResult.totalInterestPaid) },
  ];

  const updateDebt = (id: string, field: keyof DebtItem, val: string | number) => {
    setDebts((prev) => prev.map((d) => (d.id === id ? { ...d, [field]: val } : d)));
  };

  const addDebt = () => {
    setDebts((prev) => [
      ...prev,
      { id: `d-${Date.now()}`, name: "Nueva Deuda", balance: 1000, rate: 12, minPayment: 60 },
    ]);
  };

  return (
    <div className="grid lg:grid-cols-3 gap-6">
      <Card className="lg:col-span-1">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle>Tus Deudas</CardTitle>
              <CardDescription>Edita o carga desde tus cuentas</CardDescription>
            </div>
            <div className="flex gap-1">
              <Button variant="outline" size="icon-sm" onClick={loadFromAccounts} disabled={loadingReal} title="Recargar de tus cuentas">
                <RefreshCw className={`h-3.5 w-3.5 ${loadingReal ? "animate-spin" : ""}`} />
              </Button>
              <Button variant="outline" size="icon-sm" onClick={addDebt} title="Agregar deuda">
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={strategy === "avalancha" ? "default" : "outline"}
              className="flex-1 text-xs"
              onClick={() => setStrategy("avalancha")}
            >
              Avalancha (mayor tasa)
            </Button>
            <Button
              type="button"
              size="sm"
              variant={strategy === "bola" ? "default" : "outline"}
              className="flex-1 text-xs"
              onClick={() => setStrategy("bola")}
            >
              Bola de nieve (menor saldo)
            </Button>
          </div>

          <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
            {debts.map((d) => (
              <div key={d.id} className="p-2.5 rounded-lg border border-border bg-accent/20 space-y-2">
                <div className="flex items-center gap-1.5">
                  <Input
                    value={d.name}
                    onChange={(e) => updateDebt(d.id, "name", e.target.value)}
                    className="h-7 text-xs flex-1"
                  />
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setDebts((prev) => prev.filter((x) => x.id !== d.id))}
                    className="hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <div>
                    <Label className="text-[10px] text-muted-foreground">Saldo</Label>
                    <Input type="number" value={d.balance} onChange={(e) => updateDebt(d.id, "balance", parseFloat(e.target.value) || 0)} className="h-7 text-xs tabular-nums" />
                  </div>
                  <div>
                    <Label className="text-[10px] text-muted-foreground">Tasa %</Label>
                    <Input type="number" step="0.5" value={d.rate} onChange={(e) => updateDebt(d.id, "rate", parseFloat(e.target.value) || 0)} className="h-7 text-xs tabular-nums" />
                  </div>
                  <div>
                    <Label className="text-[10px] text-muted-foreground">Mínimo</Label>
                    <Input type="number" value={d.minPayment} onChange={(e) => updateDebt(d.id, "minPayment", parseFloat(e.target.value) || 0)} className="h-7 text-xs tabular-nums" />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-border">
            <Label className="text-sm font-semibold text-primary">Aporte Extra Mensual (B/.)</Label>
            <Input type="number" value={extraPayment} onChange={(e) => setExtraPayment(Number(e.target.value) || 0)} className="mt-1 bg-primary/10 border-primary/20" />
            <input type="range" min="0" max="2000" step="50" value={Math.min(2000, extraPayment)} onChange={(e) => setExtraPayment(Number(e.target.value))} className="w-full mt-2 accent-primary" />
          </div>
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Impacto de Acelerar Pagos</CardTitle>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div className="bg-muted p-4 rounded-xl border border-border">
              <p className="text-xs text-muted-foreground">Tiempo Ahorrado</p>
              <p className="text-2xl font-bold text-positive">
                {Math.floor(monthsSaved / 12)} años, {monthsSaved % 12} meses
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Saldrás en {(extraResult.months / 12).toFixed(1)} años en vez de {(baseResult.months / 12).toFixed(1)}
              </p>
            </div>
            <div className="bg-muted p-4 rounded-xl border border-border">
              <p className="text-xs text-muted-foreground">Intereses Ahorrados</p>
              <p className="text-2xl font-bold text-positive tabular-nums">{formatCurrency(interestSaved)}</p>
              <p className="text-xs text-muted-foreground mt-1">
                Estrategia: {strategy === "avalancha" ? "Avalancha" : "Bola de Nieve"}
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="h-[260px] mt-2">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(222 25% 14%)" />
              <XAxis dataKey="name" tick={{ fontSize: 12, fill: "hsl(215 20% 55%)" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12, fill: "hsl(215 20% 55%)" }} axisLine={false} tickLine={false} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
              <Tooltip cursor={{ fill: "rgba(255,255,255,0.05)" }} content={<GenericTooltip />} />
              <Bar dataKey="Intereses Pagados" fill="#ef4444" radius={[4, 4, 0, 0]} barSize={64} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  );
}

export default function SimuladoresPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Simuladores (What-If)"
        description="Simula interés compuesto y estrategias de pago acelerado con tus deudas reales."
      />

      <Tabs defaultValue="inversion" className="w-full">
        <TabsList className="mb-6 bg-card border border-border p-1">
          <TabsTrigger value="inversion" className="px-6">Interés Compuesto</TabsTrigger>
          <TabsTrigger value="deuda" className="px-6">Avalancha / Bola de Nieve</TabsTrigger>
        </TabsList>
        <TabsContent value="inversion">
          <InteresCompuesto />
        </TabsContent>
        <TabsContent value="deuda">
          <EstrategiaDeuda />
        </TabsContent>
      </Tabs>
    </div>
  );
}
