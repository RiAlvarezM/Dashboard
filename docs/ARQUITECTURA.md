# Arquitectura y Mapa Técnico del Repositorio

Este documento describe cómo está construido el Dashboard Financiero, dónde vive cada dato y cuáles son las piezas actuales (web moderna + scripts legacy).

---

## Vista General

```mermaid
flowchart LR
    User["Navegador (Desktop / Móvil)"] --> Auth["/auth (Supabase Auth)"]
    User --> App["Next.js App Router web/app/(app)/*"]
    App --> DataTS["web/lib/data.ts (Lecturas directas)"]
    App --> APIRoutes["web/app/api/* (Escrituras parciales)"]
    DataTS --> Supabase[("Supabase PostgreSQL")]
    APIRoutes --> Supabase
    LocalFiles["CSV / JSON locales (raíz)"] -. "npm run migrate:supabase" .-> Supabase
    Legacy["Streamlit / FastAPI (raíz)"] --> LocalFiles
```

> **Nota importante:** Actualmente existe una inconsistencia técnica: las lecturas se hacen directamente desde el cliente con `web/lib/data.ts`, mientras que algunas escrituras pasan por `web/app/api/*` (sin token JWT) y otras van directo a Supabase escribiendo en tablas distintas (`config` vs `cuentas`/`propiedades`). Esto está documentado como **P0** en [`REVISION_USABILIDAD.md`](./REVISION_USABILIDAD.md).

---

## Stack Tecnológico (`web/`)

- **Framework**: Next.js 16.2.3 (App Router) + React 19.2.4 + TypeScript 5
- **Estilos**: Tailwind CSS 4 + tokens HSL dark-mode en `web/app/globals.css`
- **Componentes UI**: Primitivos Radix UI (`dialog`, `select`, `tabs`, `progress`, etc.) en `web/components/ui/`
- **Gráficos**: Recharts 3.8.1
- **Íconos**: Lucide React
- **Base de Datos y Auth**: Supabase (`@supabase/supabase-js` + `@supabase/ssr`)
- **Fechas**: `date-fns` 4

---

## Esquema de Base de Datos (Supabase)

Definido en [`web/db/schema-supabase.sql`](../web/db/schema-supabase.sql):

| Tabla | Clave Única | Columnas Principales | Uso |
|---|---|---|---|
| `cuentas` | `nombre_cuenta` | `categoria`, `nombre_cuenta`, `monto_objetivo`, `incluir`, `ultimo_valor` | Catálogo de cuentas activas/inactivas y último saldo registrado. |
| `networth` | `fecha` | `fecha`, `ahorro`, `inversion`, `jubilacion`, `deuda`, `prestamo` | Histórico de patrimonio (propiedades y vehículos se calculan dinámicamente). |
| `flows` | `id` | `id`, `kind`, `name`, `amount`, `frequency`, `start_date`, `end_date`, `day_of_month`, `notes` | Flujos recurrentes y puntuales del Flujo Anual. |
| `puntos` | `(fecha, categoria)` | `fecha`, `categoria`, `valor` | Histórico de puntos y millas por programa. |
| `propiedades` | `propiedad` | `propiedad`, `valor_avaluo`, `fecha_avaluo` | Bienes raíces y valor de avalúo para el cálculo de patrimonio. |
| `config` | `key` | `key`, `value` (JSONB) | Configuraciones flexibles en JSON (ver tabla abajo). |

### Tablas Propuestas (Nuevos Módulos)

| Tabla Propuesta | Propósito | Columnas Clave |
|---|---|---|
| `user_profiles` | Consola de Administración de Usuarios | `id` (FK `auth.users`), `email`, `nombre`, `alias` (ej. `R.A.`, `G.G.`), `rol` (`admin` \| `miembro` \| `lectura`), `activo`, `permisos` (JSONB). |
| `transacciones` | Movimientos del día a día y Flujo de Caja Real | `id`, `fecha`, `tipo_origen` (del app externo), `tipo_real` (`ingreso` \| `gasto` \| `inversion` \| `transferencia`), `categoria`, `subcategoria`, `descripcion`, `monto`, `cuenta`, `usuario_id`, `notas`. |
| `reglas_clasificacion` | Auto-separación de Inversiones vs Gastos | `id`, `campo` (`categoria` \| `descripcion` \| `cuenta`), `patron`, `tipo_destino` (`inversion` \| `gasto` \| `transferencia`), `categoria_destino`, `activa`. |

### Claves dentro de la tabla `config` (JSONB)

| `key` | Archivo local equivalente | Qué almacena |
|---|---|---|
| `perfil` | `perfil.json` | Nombre, moneda, locale, año nacimiento y defaults de jubilación. |
| `presupuesto` | `presupuesto.json` | Objeto `{ ingresos, gastos, inversiones }` con montos mensuales por ítem. |
| `tarjetas` | `tarjetas.json` | Lista de tarjetas/servicios (`fecha_corte`, seguros, `pagable_via_banesco`) y `fuentes_disponible`. |
| `vehiculos` | `vehiculos.json` | Lista de autos (`valor_original`, `anio_compra`, `tasa_depreciacion`). |
| `prestamos` | `prestamos.json` | Arreglo `{ prestamos: [...] }` con tablas de amortización completas. |
| `puntos_config` | `puntos.json` | Catálogo de programas de puntos (`id`, `nombre`, `color`, `equivalencia_dolar`, `grupo`) y grupos. |

---

## Fórmulas Financieras Clave (`web/lib/calculations.ts`)

- **Total Financiero** = `Ahorro + Inversión + Jubilación - Deuda`
- **Disponible** = `Ahorro - Deuda`
- **Patrimonio Neto** = `Total Financiero - Préstamo + Propiedades + Automóviles`
- **Depreciación de Vehículos** = `valor_original * (1 - tasa_depreciacion) ^ años` (tasa por defecto: `20%` anual)
- **Propiedades a una fecha** = Suma de `Valor_Avaluo` de propiedades cuya `Fecha_Avaluo <= fecha`
- **Seguros de Tarjetas (`flujo-mensual-client.tsx`)**:
  - `smartcash`: tarifa fija `base` si `saldo <= umbral`, si no `saldo * pct * (1 + itbms)`.
  - `por_millar_fraccion`: `ceil(saldo / 1000) * costo_por_millar`.
  - `por_millar_diario`: `(saldo / 1000) * costo_por_millar * (diasMes / 30)`.

---

## Inventario de API Routes (`web/app/api/`)

| Endpoint | Métodos | Estado Actual |
|---|---|---|
| `/api/cuentas` | `GET`, `PUT` | ⚠️ `PUT` escribe en `config` en vez de tabla `cuentas`. |
| `/api/networth` | `GET`, `POST`, `DELETE` | ⚠️ No usa JWT del request; `upsert` sin `onConflict`. |
| `/api/propiedades` | `GET`, `PUT` | ⚠️ `PUT` escribe en `config` en vez de tabla `propiedades`. |
| `/api/vehiculos` | `GET`, `PUT` | ⚠️ `upsert` sin `onConflict`. |
| `/api/perfil` | `GET`, `PUT` | ⚠️ `upsert` sin `onConflict`. |
| `/api/presupuesto` | `GET`, `PUT` | ⚠️ No usa JWT del request; `upsert` sin `onConflict`. |
| `/api/flujo` | `GET`, `PUT` | ⚠️ No usa JWT del request. |
| `/api/tarjetas` | `GET`, `PUT` | ⚠️ `upsert` sin `onConflict`; cliente sobreescribe sin `fuentes_disponible`. |
| `/api/prestamos` | `GET`, `PUT` | ⚠️ Cliente envía `{ data }` en vez de `PrestamosData`; sin JWT. |
| `/api/puntos` | `GET`, `POST` | ⚠️ No usa JWT del request; `upsert` sin `onConflict`. |
| `/api/puntos-config` | `GET`, `PUT` | ✅ Usa `onConflict: "key"` y token JWT. |

---

## Archivos Legacy y Temporales (Candidatos a Limpieza)

| Ubicación | Descripción | Recomendación |
|---|---|---|
| `Inicio.py`, `app.py`, `api.py`, `utils.py`, `init_data.py`, `pages/` | App original en Python/Streamlit + FastAPI | Mover a `legacy/` o documentar como solo archivo histórico si ya usas 100% `web/`. |
| `web/scratch.txt` | Pegado de prueba de tabla de amortización | Eliminar. |
| `web/test-rls.mjs`, `web/test-supabase.mjs` | Scripts temporales de diagnóstico de conexión | Eliminar o mover a `web/scripts/` si se usan. |
| `web/scripts/migrate-data.mjs`, `web/db/schema.sql` | Restos de la migración anterior a Cloudflare D1 | Eliminar si ya no se usa Cloudflare. |
| `web/TODO_CREDENCIALES.md`, `web/VERCEL_VS_CLOUDFLARE.md` | Notas temporales de migración | Consolidar o archivar. |
| `mejoras_checklist.json` | Checklist antiguo de la versión Streamlit | Reemplazar por `docs/REVISION_USABILIDAD.md`. |
