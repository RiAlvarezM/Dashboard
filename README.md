# Dashboard Financiero Personal

Sistema integral de gestión, seguimiento y proyección de finanzas personales construido con **Next.js 16 + React 19 + TypeScript + Tailwind CSS 4 + Recharts + Firebase** (Cloud Firestore + Firebase Auth + Firebase Admin SDK) para el proyecto **`networth-algam-dev`**.

Centraliza patrimonio neto, cuentas bancarias, inversiones, flujo de caja real día a día (separando automáticamente inversiones de gastos), tarjetas de crédito, presupuesto, flujo anual, amortización de préstamos, jubilación, simuladores, puntos/millas y administración de usuarios.

---

## Documentación y Archivos de Ayuda

| Documento | Propósito |
|---|---|
| [web/FIREBASE_SETUP.md](./web/FIREBASE_SETUP.md) | Guía paso a paso de Firebase (`networth-algam-dev`), reglas de Firestore y Service Account. |
| [docs/REVISION_USABILIDAD.md](./docs/REVISION_USABILIDAD.md) | Auditoría completa de usabilidad y mejoras aplicadas (P0 / P1 / P2). |
| [docs/ARQUITECTURA.md](./docs/ARQUITECTURA.md) | Mapa técnico de rutas, API endpoints y colecciones de Firestore. |
| [docs/GUIA_DATA_DIA_A_DIA.md](./docs/GUIA_DATA_DIA_A_DIA.md) | Guía de carga, conciliación y separación de Inversiones vs Gastos Reales. |
| [docs/CHECKLIST_REVISION.md](./docs/CHECKLIST_REVISION.md) | Checklist práctico de QA (desktop, móvil, persistencia y cálculos). |

---

## Módulos de la Aplicación (`web/`)

| Ruta | Módulo | Descripción |
|---|---|---|
| `/analisis` | **Análisis** | KPIs de patrimonio, filtros temporales (`6M`, `1A`, `3A`, `Todo`), evolución histórica de patrimonio vs préstamos y deuda. |
| `/patrimonio` | **Patrimonio** | Registro de saldos por cuenta (Ahorro, Inversión, Jubilación, Deuda, Préstamos), variaciones vs corte anterior e historial con exportación CSV. |
| `/flujo-real` | **Día a Día & Flujo Real** | Importador y conciliador de CSV del app de gastos (`Gastos`, `Ingresos`, `Budget`, `Transferencias`), motor de reglas que separa **Inversiones** (incluyendo SIACAP) de **Gastos Reales**, cálculo del **Flujo de Caja Real** y vista de transferencias. |
| `/flujo-mensual` | **Flujo Mensual** | Cronograma de pago de tarjetas de crédito y servicios, cálculo de seguros, fechas sugeridas de pago y consolidación vía Banesco. |
| `/presupuesto` | **Presupuesto** | Gestión mensual de ingresos, gastos e inversiones con renombrado inline, distribución y top 10 gastos. |
| `/flujo` | **Flujo Anual** | Proyección mes a mes con selector de año y edición completa de flujos recurrentes y puntuales. |
| `/prestamos` | **Préstamos** | Seguimiento de hipotecas y préstamos con importación desde Excel, barra de progreso y gestión de préstamos. |
| `/jubilacion` | **Jubilación** | Proyección de retiro, cálculo de aporte mensual necesario y análisis de sensibilidad. |
| `/simuladores` | **Simuladores** | Calculadoras *What-If*: interés compuesto y estrategia Avalancha / Bola de Nieve conectada a tus deudas reales. |
| `/puntos` | **Puntos & Millas** | Seguimiento histórico, gráficos por grupo y valoración estimada en moneda (`equivalencia_dolar`). |
| `/configuracion` | **Configuración** | Perfil de usuario, cuentas, tarjetas/servicios, programas de puntos, vehículos (depreciación) y propiedades (avalúos). |
| `/admin` | **Administración** | Consola de usuarios: alta en Firebase Auth, roles (`Admin`, `Miembro`, `Solo Lectura`), activación/desactivación y permisos por módulo. |
| `/auth` | **Autenticación** | Registro e inicio de sesión con Firebase Auth. |

---

## Inicio Rápido

```bash
cd web
npm install
cp .env.local.example .env.local   # Completa tus llaves de networth-algam-dev
npm run dev
```

Para la carga masiva inicial del CSV histórico a Firestore:
```bash
cd web
npm run sync:transacciones -- data/data_completa.csv
```
