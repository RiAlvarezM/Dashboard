# Dashboard Financiero Personal

Sistema integral de gestión, seguimiento y proyección de finanzas personales. Centraliza patrimonio neto, cuentas bancarias, inversiones, tarjetas de crédito, presupuesto, flujo de caja anual/mensual, amortización de préstamos, jubilación, simuladores y programas de puntos/millas.

El repositorio contiene:
1. **Aplicación Web (`web/`) — Principal**: Next.js 16 + React 19 + TypeScript + Tailwind CSS 4 + Recharts + **Supabase** (PostgreSQL + Auth).
2. **Aplicación Python (raíz) — Legacy / Local**: Versión original en Streamlit + FastAPI que opera sobre archivos locales `*.csv` y `*.json`.

---

## Documentación y Archivos de Ayuda

Para revisar el proyecto, priorizar mejoras y cargar datos nuevos del día a día, consulta las guías en [`docs/`](./docs/):

| Documento | Propósito |
|---|---|
| [docs/REVISION_USABILIDAD.md](./docs/REVISION_USABILIDAD.md) | Auditoría completa de usabilidad y bugs críticos (P0 / P1 / P2), matriz pantalla por pantalla y plan de acción. |
| [docs/ARQUITECTURA.md](./docs/ARQUITECTURA.md) | Mapa técnico de rutas, API endpoints, esquema de Supabase, flujo de datos y archivos legacy. |
| [docs/GUIA_DATA_DIA_A_DIA.md](./docs/GUIA_DATA_DIA_A_DIA.md) | Formatos y plantillas para pasar nueva data del día a día y propuesta de módulo de gastos diarios. |
| [docs/CHECKLIST_REVISION.md](./docs/CHECKLIST_REVISION.md) | Checklist práctico de QA (desktop, móvil, persistencia en Supabase y validación de cálculos). |

---

## Módulos de la Aplicación Web

| Ruta | Módulo | Descripción |
|---|---|---|
| `/analisis` | **Inicio / Análisis** | KPIs de patrimonio, filtros temporales (`6M`, `1A`, `3A`, `Todo`), evolución histórica de patrimonio vs préstamos y deuda. |
| `/patrimonio` | **Patrimonio** | Registro de saldos por cuenta (Ahorro, Inversión, Jubilación, Deuda, Préstamos), variaciones vs corte anterior e historial con exportación CSV. |
| `/flujo-real` | **Día a Día & Flujo Real** | Importador multi-sección de CSV del app de gastos, motor de reglas que separa **Inversiones** de **Gastos Reales**, cálculo del **Flujo de Caja Real** y vista de transferencias. |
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
│   ├── REVISION_USABILIDAD.md    # Auditoría UX y bugs priorizados
│   ├── ARQUITECTURA.md           # Mapa técnico y esquema de BD
│   ├── GUIA_DATA_DIA_A_DIA.md    # Guía para pasar data nueva del día a día
│   └── CHECKLIST_REVISION.md     # Checklist de pruebas y validación
├── web/                          # Aplicación Web principal (Next.js + Supabase)
│   ├── app/
│   │   ├── (app)/                # Páginas protegidas con Sidebar y BottomNav
│   │   ├── api/                  # API Routes (Next.js Route Handlers)
│   │   ├── auth/                 # Login / Registro
│   │   └── simuladores/          # Simuladores (pendiente mover dentro de (app))
│   ├── components/               # Layout, navegación, menú de usuario y UI base (Radix)
│   ├── db/                       # Esquemas SQL (schema-supabase.sql)
│   ├── lib/                      # Acceso a Supabase (data.ts), auth.ts, cálculos y utilidades
│   ├── scripts/                  # Scripts de migración y seed (migrate-to-supabase.mjs)
│   └── types/                    # Definiciones TypeScript compartidas
├── Inicio.py / app.py / api.py   # Aplicación legacy en Python (Streamlit / FastAPI)
├── pages/                        # Páginas de la versión Streamlit legacy
└── *.csv / *.json                # Respaldos / fuente de datos local
```

---

## Inicio Rápido (Aplicación Web)

### Requisitos
- Node.js 20+
- Cuenta y proyecto en [Supabase](https://app.supabase.com)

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
Ejecuta el contenido de [`web/db/schema-supabase.sql`](./web/db/schema-supabase.sql) en el **SQL Editor** de Supabase (es idempotente) para crear las tablas `cuentas`, `networth`, `flows`, `puntos`, `propiedades`, `config`, `transacciones`, `reglas_clasificacion` y `user_profiles`.

### 4. Migrar datos locales (opcional)
Si deseas cargar los CSV/JSON locales de la raíz hacia Supabase:
```bash
cd web
# Agrega temporalmente SUPABASE_SERVICE_KEY en .env.local
npm run migrate:supabase
# Elimina SUPABASE_SERVICE_KEY de .env.local al terminar
```

### 5. Ejecutar en desarrollo
```bash
cd web
npm run dev
```
Abre [http://localhost:3000](http://localhost:3000).

---

## Aplicación Legacy (Python / Streamlit)

Solo si necesitas consultar la versión anterior basada en archivos locales:

```bash
pip install streamlit pandas plotly fastapi uvicorn
streamlit run Inicio.py
```

---

## Guías Históricas en `web/`

- [`web/SUPABASE_SETUP.md`](./web/SUPABASE_SETUP.md) — Configuración paso a paso de Supabase.
- [`web/AUTH_SETUP.md`](./web/AUTH_SETUP.md) — Configuración de autenticación.
- [`web/MIGRATION_SUMMARY.md`](./web/MIGRATION_SUMMARY.md) — Resumen de la migración desde Cloudflare.
