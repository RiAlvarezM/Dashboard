# Dashboard Financiero Personal

Sistema integral de gestión, seguimiento y proyección de finanzas personales construido con **Next.js 16 + React 19 + TypeScript + Tailwind CSS 4 + Recharts + Supabase** (PostgreSQL + Auth).

Centraliza patrimonio neto, cuentas bancarias, inversiones, flujo de caja real día a día (separando automáticamente inversiones de gastos), tarjetas de crédito, presupuesto, flujo anual, amortización de préstamos, jubilación, simuladores, puntos/millas y administración de usuarios.

---

## Documentación y Archivos de Ayuda

| Documento | Propósito |
|---|---|
| [docs/REVISION_USABILIDAD.md](./docs/REVISION_USABILIDAD.md) | Auditoría completa de usabilidad y mejoras aplicadas (P0 / P1 / P2). |
| [docs/ARQUITECTURA.md](./docs/ARQUITECTURA.md) | Mapa técnico de rutas, API endpoints y esquema de Supabase. |
| [docs/GUIA_DATA_DIA_A_DIA.md](./docs/GUIA_DATA_DIA_A_DIA.md) | Guía de carga, conciliación y separación de Inversiones vs Gastos Reales. |
| [docs/CHECKLIST_REVISION.md](./docs/CHECKLIST_REVISION.md) | Checklist práctico de QA (desktop, móvil, persistencia y cálculos). |

---

## Módulos de la Aplicación (`web/`)

| Ruta | Módulo | Descripción |
|---|---|---|
| `/analisis` | **Análisis** | KPIs de patrimonio, filtros temporales (`6M`, `1A`, `3A`, `Todo`), evolución histórica de patrimonio vs préstamos y deuda. |
| `/patrimonio` | **Patrimonio** | Registro de saldos por cuenta (Ahorro, Inversión, Jubilación, Deuda, Préstamos), variaciones vs corte anterior e historial con exportación CSV. |
| `/flujo-real` | **Día a Día & Flujo Real** | Importador y conciliador de CSV del app de gastos (`Gastos`, `Ingresos`, `Budget`, `Transferencias`), motor de reglas que separa **Inversiones** de **Gastos Reales**, cálculo del **Flujo de Caja Real** y vista de transferencias. |
| `/flujo-mensual` | **Flujo Mensual** | Cronograma de pago de tarjetas de crédito y servicios, cálculo de seguros, fechas sugeridas de pago y consolidación vía Banesco. |
| `/presupuesto` | **Presupuesto** | Gestión mensual de ingresos, gastos e inversiones con renombrado inline, distribución y top 10 gastos. |
| `/flujo` | **Flujo Anual** | Proyección mes a mes con selector de año y edición completa de flujos recurrentes y puntuales. |
| `/prestamos` | **Préstamos** | Seguimiento de hipotecas y préstamos con importación desde Excel, barra de progreso y gestión de préstamos. |
| `/jubilacion` | **Jubilación** | Proyección de retiro, cálculo de aporte mensual necesario y análisis de sensibilidad. |
| `/simuladores` | **Simuladores** | Calculadoras *What-If*: interés compuesto y estrategia Avalancha / Bola de Nieve conectada a tus deudas reales. |
| `/puntos` | **Puntos & Millas** | Seguimiento histórico, gráficos por grupo y valoración estimada en moneda (`equivalencia_dolar`). |
| `/configuracion` | **Configuración** | Perfil de usuario, cuentas, tarjetas/servicios, programas de puntos, vehículos (depreciación) y propiedades (avalúos). |
| `/admin` | **Administración** | Consola de usuarios: alta/invitación con Supabase Auth, roles (`Admin`, `Miembro`, `Solo Lectura`), activación/desactivación y permisos por módulo. |
| `/auth` | **Autenticación** | Registro e inicio de sesión con Supabase Auth. |

---

## Estructura del Repositorio

```text
Dashboard/
├── README.md                     # Este documento
├── docs/                         # Guías de revisión, arquitectura y carga de datos
│   ├── REVISION_USABILIDAD.md
│   ├── ARQUITECTURA.md
│   ├── GUIA_DATA_DIA_A_DIA.md
│   └── CHECKLIST_REVISION.md
└── web/                          # Aplicación Web (Next.js 16 + Supabase)
    ├── app/
    │   ├── (app)/                # Páginas protegidas con Sidebar y BottomNav móvil
    │   ├── api/                  # API Routes (Next.js Route Handlers + Admin Auth)
    │   └── auth/                 # Login / Registro
    ├── components/               # Layout, navegación, toasts, confirmaciones y UI base
    ├── db/                       # Esquema SQL idempotente (schema-supabase.sql)
    ├── lib/                      # Acceso a Supabase (data.ts), auth.ts, cálculos y parser CSV
    ├── scripts/                  # Scripts de migración y utilidades
    └── types/                    # Definiciones TypeScript compartidas
```

---

## Inicio Rápido

### Requisitos
- Node.js 20+
- Proyecto en [Supabase](https://app.supabase.com)

### 1. Instalar dependencias
```bash
cd web
npm install
```

### 2. Configurar variables de entorno
Crea `web/.env.local` con las credenciales de tu proyecto Supabase:
```env
NEXT_PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=tu-anon-key

# Opcional — requerido para crear/invitar/desactivar usuarios desde /admin (solo servidor, NUNCA NEXT_PUBLIC_)
SUPABASE_SERVICE_ROLE_KEY=tu-service-role-key
```
> **Seguridad:** Nunca subas `.env.local` ni `SUPABASE_SERVICE_ROLE_KEY` al repositorio.

### 3. Crear / actualizar el esquema en Supabase
Ejecuta [`web/db/schema-supabase.sql`](./web/db/schema-supabase.sql) en el **SQL Editor** de Supabase (es idempotente) para crear las tablas `cuentas`, `networth`, `flows`, `puntos`, `propiedades`, `config`, `transacciones`, `reglas_clasificacion` y `user_profiles`.

### 4. Ejecutar en desarrollo
```bash
cd web
npm run dev
```
Abre [http://localhost:3000](http://localhost:3000).
