"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  BarChart2,
  Building,
  Receipt,
  Landmark,
  PiggyBank,
  Wallet,
  CalendarDays,
  CreditCard,
  Calculator,
  Award,
  Settings,
  ShieldCheck,
  TrendingUp,
  MoreHorizontal,
  X,
} from "lucide-react";
import { UserMenu } from "@/components/user-menu";

export const NAV_ITEMS = [
  { href: "/analisis", label: "Análisis", icon: BarChart2, group: "principal" },
  { href: "/patrimonio", label: "Patrimonio", icon: Building, group: "principal" },
  { href: "/flujo-real", label: "Día a Día", icon: Receipt, group: "principal" },
  { href: "/flujo-mensual", label: "Flujo Mensual", icon: CreditCard, group: "principal" },
  { href: "/presupuesto", label: "Presupuesto", icon: Wallet, group: "planificacion" },
  { href: "/flujo", label: "Flujo Anual", icon: CalendarDays, group: "planificacion" },
  { href: "/prestamos", label: "Préstamos", icon: Landmark, group: "planificacion" },
  { href: "/jubilacion", label: "Jubilación", icon: PiggyBank, group: "planificacion" },
  { href: "/simuladores", label: "Simuladores", icon: Calculator, group: "herramientas" },
  { href: "/puntos", label: "Puntos", icon: Award, group: "herramientas" },
  { href: "/configuracion", label: "Configuración", icon: Settings, group: "sistema" },
  { href: "/admin", label: "Administración", icon: ShieldCheck, group: "sistema" },
] as const;

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="hidden lg:flex flex-col w-56 min-h-screen border-r border-border bg-card shrink-0">
      {/* Logo */}
      <div className="flex items-center gap-2.5 px-5 py-5 border-b border-border">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
          <TrendingUp className="h-4 w-4 text-primary" />
        </div>
        <div>
          <p className="text-sm font-semibold">Dashboard</p>
          <p className="text-xs text-muted-foreground">Finanzas Personales</p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(href + "/");
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all",
                active
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {label}
            </Link>
          );
        })}
      </nav>

      {/* User Menu */}
      <UserMenu />

      {/* Footer */}
      <div className="px-5 py-3 border-t border-border">
        <p className="text-[11px] text-muted-foreground/70">Dashboard Financiero · 2026</p>
      </div>
    </aside>
  );
}

// Mobile bottom nav + "Más" drawer so ALL 12 sections & Logout are reachable on mobile
export function BottomNav() {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);

  const primaryItems = NAV_ITEMS.slice(0, 4);
  const moreItems = NAV_ITEMS.slice(4);
  const moreActive = moreItems.some((item) => pathname === item.href || pathname.startsWith(item.href + "/"));

  return (
    <>
      {moreOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end bg-black/70 backdrop-blur-xs">
          <div className="bg-card border-t border-border rounded-t-2xl max-h-[82vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <p className="text-sm font-semibold">Todos los módulos</p>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Cerrar menú"
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 p-4 overflow-y-auto">
              {moreItems.map(({ href, label, icon: Icon }) => {
                const active = pathname === href || pathname.startsWith(href + "/");
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMoreOpen(false)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-xl border p-3 text-sm font-medium transition-colors",
                      active
                        ? "border-primary/40 bg-primary/10 text-primary"
                        : "border-border bg-background/40 text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{label}</span>
                  </Link>
                );
              })}
            </div>
            <UserMenu />
          </div>
        </div>
      )}

      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-card/95 backdrop-blur border-t border-border">
        <div className="flex">
          {primaryItems.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(href + "/");
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors",
                  active ? "text-primary" : "text-muted-foreground"
                )}
              >
                <Icon className="h-5 w-5" />
                <span className="truncate max-w-[70px]">{label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={cn(
              "flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors",
              moreActive || moreOpen ? "text-primary" : "text-muted-foreground"
            )}
          >
            <MoreHorizontal className="h-5 w-5" />
            <span>Más</span>
          </button>
        </div>
      </nav>
    </>
  );
}
