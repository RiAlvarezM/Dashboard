# Revisión de Usabilidad y Auditoría Técnica

Este documento consolida los hallazgos encontrados al revisar todo el código de la aplicación web (`web/`). Está organizado por severidad (**P0 Críticos**, **P1 Usabilidad Core**, **P2 Mejoras y Limpieza**) y por pantalla, para que podamos atacar los arreglos en orden.

---

## Resumen Ejecutivo

La aplicación tiene una excelente base visual (tema oscuro consistente, tarjetas limpias, gráficos con Recharts, buena cobertura de módulos financieros). Sin embargo, durante la migración a Supabase y la adición de módulos aparecieron **desalineaciones graves entre dónde se leen y dónde se guardan los datos**, **falta de feedback al usuario** y **brechas de navegación/edición** que afectan el uso diario.

| Prioridad | Cantidad | Impacto |
|---|---|---|
| **P0 — Críticos** | 8 | Pérdida silenciosa de cambios, corrupción de JSON, pantallas inaccesibles en móvil o sin menú. |
| **P1 — Usabilidad Core** | 11 | Acciones bloqueadas (no poder renombrar/editar), datos ficticios, gráficos engañosos, borrados sin confirmación. |
| **P2 — Pulido y Día a Día** | 7 | Falta de moneda dinámica, filtros de rango, módulo de gastos diarios y limpieza de archivos temporales. |

---

## Hallazgos P0 — Críticos (Resolver primero)

### 1. `Cuentas` y `Propiedades` se leen de sus tablas, pero se guardan en la tabla `config`
- **Archivos afectados**:
  - `web/lib/data.ts` (`getCuentas()` lee de tabla `cuentas`; `getPropiedades()` lee de tabla `propiedades`)
  - `web/app/(app)/configuracion/configuracion-client.tsx` (guarda `cuentas` y `propiedades` en tabla `config`)
  - `web/app/api/cuentas/route.ts` y `web/app/api/propiedades/route.ts` (escriben en tabla `config`)
- **Problema**: Cualquier cambio a cuentas, saldos o propiedades desde **Configuración** o **Patrimonio** se guarda en otro sitio y **desaparece al recargar**.
- **Solución**: Unificar una única fuente de verdad (usar las tablas dedicadas `cuentas` y `propiedades` mediante `saveCuentas` / `savePropiedades` con cliente autenticado, o migrar todo de forma consistente).

### 2. Guardar en `Flujo Mensual` borra `fuentes_disponible` y rompe la página
- **Archivos afectados**:
  - `web/app/(app)/flujo-mensual/flujo-mensual-client.tsx` (`handleSave`)
  - `web/app/(app)/flujo-mensual/page.tsx`
- **Problema**:
  1. `handleSave` envía `PUT /api/tarjetas` con `{ tarjetas: updatedTarjetas }`, **eliminando `fuentes_disponible`**. Al recargar, `fuentes_disponible.categorias.includes(...)` falla.
  2. Además, `page.tsx` lee el saldo de las tarjetas desde `cuentas.Ultimo_Valor` e ignora `t.saldo` incluso para ítems con `tipo === "servicio"` (Tigo, IDAAN, Luz).
  3. Si activas "Consolidar vía Banesco" y no existe una tarjeta con `id === "banesco"`, la app hace crash (`find(...)!`).
- **Solución**: Preservar `fuentes_disponible` al guardar, soportar `t.saldo` en servicios y sincronizar saldos de tarjetas con `cuentas`, y validar que exista la tarjeta consolidadora antes de habilitar el toggle.

### 3. Guardar en `Préstamos` envuelve el JSON en `{ data }` y corrompe el formato
- **Archivos afectados**:
  - `web/app/(app)/prestamos/prestamos-client.tsx` (`body: JSON.stringify({ data })`)
  - `web/app/api/prestamos/route.ts` (espera `PrestamosData`, es decir `{ prestamos: [...] }`)
- **Problema**: Al guardar, guarda `{ data: { prestamos: [...] } }` en `config.prestamos`. Al recargar, `initialData.prestamos` es `undefined` y la vista falla.
- **Solución**: Enviar `JSON.stringify(data)` directamente y validar el esquema en el endpoint.

### 4. Autenticación JWT ausente en llamadas `/api/*` y `onConflict` faltante en `upsert`
- **Archivos afectados**:
  - `web/lib/data.ts` (`upsert` en `config`, `networth` y `puntos` sin `onConflict`)
  - Todas las vistas cliente que hacen `fetch("/api/...")` sin header `Authorization: Bearer <token>`
  - `web/app/(app)/configuracion/configuracion-client.tsx` (no revisa `{ error }` en `Promise.all`)
- **Problema**:
  - En PostgreSQL, las tablas tienen `id` como PRIMARY KEY y `key`/`fecha` como `UNIQUE`. Hacer `.upsert(...)` sin `{ onConflict: "key" }` / `{ onConflict: "fecha" }` falla en actualizaciones.
  - Si RLS está activo en Supabase, las rutas `/api/*` sin JWT o los `upsert` silenciosos fallan sin avisar al usuario.
- **Solución**: Centralizar el acceso de escritura (ya sea directo con cliente Supabase autenticado desde `lib/data.ts` o pasando el JWT consistentemente), agregar `onConflict` a todos los `upsert`, y siempre verificar `if (error) throw error`.

### 5. `Simuladores` está fuera del layout `(app)` — atrapa al usuario sin navegación
- **Archivo afectado**: `web/app/simuladores/page.tsx`
- **Problema**: No está dentro de `web/app/(app)/`. Al hacer clic en "Simuladores" en el sidebar, desaparecen el Sidebar, el BottomNav, el `ProtectedRoute` y el contenedor `max-w-7xl`.
- **Solución**: Mover a `web/app/(app)/simuladores/page.tsx`.

### 6. Navegación móvil (`BottomNav`) oculta 4 secciones completas
- **Archivo afectado**: `web/components/layout/sidebar.tsx` (`navItems.slice(0, 6)`)
- **Problema**: En teléfonos y tablets (`< lg`), **Flujo Mensual, Simuladores, Puntos y Configuración** son completamente inaccesibles, y tampoco hay forma de cerrar sesión (`UserMenu` solo está en el Sidebar desktop).
- **Solución**: Mostrar 4 accesos principales en `BottomNav` + botón **"Más"** que abra un drawer/sheet con todas las secciones y el perfil/cerrar sesión.

### 7. `UserMenu` usa estilos de tema claro sobre el sidebar oscuro
- **Archivo afectado**: `web/components/user-menu.tsx`
- **Problema**: Usa clases hardcodeadas `border-gray-200`, `text-gray-900`, `text-gray-700`, `hover:bg-gray-100` sobre fondo oscuro (`bg-card`), haciendo el nombre y botón casi ilegibles.
- **Solución**: Reemplazar por tokens semánticos (`border-border`, `text-foreground`, `text-muted-foreground`, `hover:bg-accent`).

### 8. `router.refresh()` no actualiza datos tras guardar o borrar
- **Archivos afectados**: `PatrimonioClient`, `PresupuestoClient`, `FlujoClient`, `PuntosClient`, `ConfiguracionClient`
- **Problema**: Como todas las páginas cargan datos en `useEffect(..., [])` del cliente, llamar a `router.refresh()` no vuelve a consultar Supabase. Al guardar o borrar registros de patrimonio/puntos, la tabla de historial no refleja el cambio hasta recargar el navegador.
- **Solución**: Actualizar el estado local tras confirmar el guardado/borrado o exponer una función `onReload()` desde cada página.

---

## Hallazgos P1 — Usabilidad Core

1. **Sin feedback visual de guardado/errores (Toasts)**
   - Casi ninguna pantalla confirma al usuario que se guardó bien ni muestra el motivo si falla (`PrestamosClient` usa `alert()` nativo del navegador; `Patrimonio`, `Presupuesto`, `Flujo`, `FlujoMensual` y `Puntos` no muestran nada).
   - **Propuesta**: Implementar un sistema de notificaciones toast ligero (ej. `sonner` o un componente Toast propio) + indicador de "Cambios sin guardar".

2. **Borrados destructivos sin confirmación**
   - En `PatrimonioClient`, `PresupuestoClient`, `FlujoClient` y `ConfiguracionClient`, un solo clic en el ícono de papelera borra registros históricos o cuentas sin pedir confirmación ni ofrecer "Deshacer".
   - **Propuesta**: Diálogo de confirmación para registros históricos y cuentas/propiedades.

3. **`Presupuesto`: imposible renombrar ítems nuevos y `NaN%` si ingresos = 0**
   - `addItem()` crea `"Nuevo item 1735..."` pero la lista muestra el nombre como texto plano no editable (`<div>{name}</div>`). Además, el botón de borrar tiene `opacity-0 group-hover:opacity-100` (invisible en móvil).
   - **Propuesta**: Hacer editable el nombre del ítem (o usar un modal/fila de alta con nombre + monto), proteger divisiones por cero y dejar visible el botón de acciones en móvil.

4. **`Préstamos`: no se puede renombrar ni borrar préstamos, y el resumen toma la última fila futura**
   - `handleAddPrestamo()` crea `"Nuevo Préstamo"` sin forma de editar su nombre/tipo ni eliminarlo.
   - `currentRecord` selecciona el `pago_num` más alto con `balance > 0` (es decir, el último mes proyectado del préstamo en vez del mes actual).
   - **Propuesta**: Permitir editar nombre/tipo/tasa y eliminar préstamo; detectar la fila actual por fecha/último pago realizado y agregar gráfica de evolución de balance + capital vs interés.

5. **`Análisis`: gráfica "Patrimonio vs Préstamos" mezcla `<Line>` dentro de `<AreaChart>`**
   - Recharts requiere `<ComposedChart>` para combinar `<Area>` y `<Line>`; dentro de `<AreaChart>`, la línea de `Prestamo` puede no renderizarse correctamente.
   - El `StatCard` de **Deuda Total** colorea en verde (`text-positive`) cuando la deuda sube y en rojo cuando baja (lógica invertida para pasivos).
   - **Propuesta**: Usar `<ComposedChart>`, agregar prop `invertTrend` a `StatCard` para Deuda/Préstamos, y añadir filtros de rango temporal (`6M`, `1A`, `3A`, `Todo`).

6. **Depreciación histórica de vehículos inconsistente**
   - `getNetWorthDB()` calcula `automoviles` con el año actual para *todos* los registros históricos, mientras que la tabla de `Patrimonio` y la exportación CSV usan el año de cada registro (`new Date(r.Fecha).getFullYear()`). Esto distorsiona la gráfica histórica de Patrimonio.
   - **Propuesta**: Calcular `calcularAutomovilesFromList(vehiculos, Number(r.fecha.slice(0, 4)))` por cada fila histórica en `getNetWorthDB()`.

7. **`Flujo Anual`: sin selector de año, sin edición de flujos y doble conteo en gráfico**
   - Está fijo en el año actual sin selector.
   - Los flujos solo se pueden crear o eliminar, no editar; y el formulario omite `end_date`, `day_of_month` y `notes`.
   - El gráfico de barras apiladas apila `Gastos + Inversiones + Flujo Neto` donde `Flujo Neto` usa `net_ex_investment` (`income - expense`), duplicando visualmente las inversiones.
   - **Propuesta**: Agregar selector de año, edición inline/modal con todos los campos, y corregir el gráfico apilado usando `net` o comparando `Ingresos` vs `Gastos + Inversiones`.

8. **`Puntos & Millas`: clase dinámica de Tailwind rota y equivalencia en dólares sin usar**
   - `grid-cols-${Math.min(groupTotals.length, 4)}` es ignorada por Tailwind en build.
   - En Configuración se define `equivalencia_dolar` por programa, pero la pantalla de Puntos nunca muestra el valor estimado en dinero.
   - **Propuesta**: Usar clases responsivas explícitas (`grid-cols-2 lg:grid-cols-4`) y mostrar el valor estimado en moneda junto al total de puntos.

9. **`Simuladores`: deudas de ejemplo hardcodeadas y tooltip incorrecto**
   - `EstrategiaDeuda` usa 3 deudas ficticias no editables (no deja editar ni cargar tus deudas reales de `cuentas`).
   - El gráfico de barras reutiliza `CustomTooltip` que antepone `"Año "` al eje X (`"Año Sín Aporte Extra"`, además con tilde incorrecta en "Sín").
   - **Propuesta**: Permitir cargar tus deudas reales o editar/agregar deudas, comparar Avalancha vs Bola de Nieve, y corregir el tooltip y ortografía.

10. **Moneda y formato regional hardcodeados**
    - `Perfil` permite configurar `moneda` y `locale`, pero `formatCurrency()` en `lib/utils.ts` usa siempre `"B/."` y `"es-PA"`, y los ejes Y de las gráficas usan `$`.
    - **Propuesta**: Leer moneda/locale desde un contexto de `Perfil` global.

11. **Íconos duplicados en Sidebar**
    - "Inicio" (`/analisis`) y "Préstamos" (`/prestamos`) comparten el ícono `Home`, mientras `BarChart2` está importado sin usarse.
    - **Propuesta**: Usar `LayoutDashboard` o `BarChart2` para Inicio/Análisis y `Landmark` o `Home` para Préstamos.

---

## Hallazgos P2 — Mejoras de Experiencia Día a Día y Limpieza

1. **Módulo / Flujo rápido para data del día a día**
   - Actualmente el dashboard es muy fuerte en fotos mensuales (Patrimonio, Presupuesto, Flujo Mensual), pero no tiene un lugar rápido para registrar movimientos diarios (gastos del día, ingresos extra, abonos a tarjetas) ni comparar **Gasto Real del Mes vs Presupuesto**.
   - Ver [`docs/GUIA_DATA_DIA_A_DIA.md`](./GUIA_DATA_DIA_A_DIA.md) para definir exactamente qué data diaria vas a cargar y diseñar la mejor pantalla para ello.
2. **Atajo "Actualización rápida" en Patrimonio y Tarjetas**: Poder actualizar solo las cuentas que cambiaron hoy, ver variación respecto al último registro (`Δ vs último`), y guardar en un clic.
3. **Estados vacíos (Empty States)**: Cuando no hay datos (ej. nuevo préstamo o sin historial), mostrar mensajes claros con botón de acción en lugar de tablas/gráficos vacíos.
4. **Accesibilidad y teclados móviles**: Usar `inputMode="decimal"` en inputs numéricos y `aria-label` en botones de solo ícono.
5. **Seguridad y limpieza de código**:
   - Eliminar o mover fuera del repo archivos temporales/debug en `web/`: `scratch.txt`, `test-rls.mjs`, `test-supabase.mjs`, `TODO_CREDENCIALES.md`, `VERCEL_VS_CLOUDFLARE.md`.
   - Revisar si los CSV/JSON personales en la raíz deben mantenerse versionados o pasar a `.gitignore` (actualmente `.gitignore` tiene `*.csv`, pero `cuentas.csv`, `data.csv`, `networth_db.csv` y `propiedades.csv` ya estaban trackeados antes).
   - Evaluar archivar la app Python legacy (`Inicio.py`, `app.py`, `api.py`, `pages/`) en una carpeta `legacy/` para reducir ruido en la raíz.

---

## Matriz Resumen por Pantalla

| Pantalla | Estado Actual | Prioridad | Problemas Clave |
|---|---|---|---|
| **Layout / Navegación** | Parcial | P0 | `BottomNav` oculta 4 páginas; `UserMenu` con estilos light-mode; ícono `Home` repetido. |
| **Análisis (`/analisis`)** | Funcional con bugs | P1 | `<Line>` dentro de `<AreaChart>`; tendencia de deuda invertida; autos históricos mal depreciados; sin filtro de fechas. |
| **Patrimonio (`/patrimonio`)** | Roto al guardar | P0 | `/api/cuentas` escribe en `config`; sin JWT; `router.refresh()` no recarga; sin confirmación al borrar; sin toast. |
| **Préstamos (`/prestamos`)** | Roto al guardar | P0 | Envía `{ data }` corrompiendo JSON; no renombra/borra préstamos; `currentRecord` agarra última fila; usa `alert()`. |
| **Jubilación (`/jubilacion`)** | Bueno | P2 | Moneda hardcodeada; sin guardar cambios a defaults del perfil; no valida `edad_retiro <= edad_actual`. |
| **Presupuesto (`/presupuesto`)** | Funcional con fricción | P1 | No permite renombrar ítems nuevos; `NaN%` con ingresos=0; borrar oculto en móvil; sin toast. |
| **Flujo Anual (`/flujo`)** | Funcional con bugs | P1 | Sin selector de año; no permite editar flujos; gráfico apilado duplica inversiones; sin toast. |
| **Flujo Mensual (`/flujo-mensual`)** | Roto al guardar | P0 | Guardar borra `fuentes_disponible`; ignora `saldo` de servicios al cargar; crash si falta Banesco al consolidar. |
| **Simuladores (`/simuladores`)** | Aislado / Demo | P0 | Fuera de `(app)` (sin sidebar ni auth); deudas ficticias hardcodeadas; tooltip con `"Año "` en barras. |
| **Puntos (`/puntos`)** | Funcional con bugs | P1 | `grid-cols-${...}` roto en Tailwind; no muestra valor en $ (`equivalencia_dolar`); no recarga historial tras guardar. |
| **Configuración (`/configuracion`)** | Roto al guardar | P0 | Escribe `cuentas` y `propiedades` en `config` en vez de sus tablas; ignora errores de Supabase; sin toast. |

---

## Plan de Acción (Estado Actual)

1. **Fase 1 — Estabilidad y Persistencia (P0)** — ✅ **Completada**:
   - `lib/data.ts` unificado con `{ onConflict }` en todos los `upsert`, tablas reales `cuentas` y `propiedades`, y depreciación histórica de vehículos por año de registro.
   - Guardado reparado en `Configuración`, `Patrimonio`, `Flujo Mensual` (preservando `fuentes_disponible` y sincronizando cuentas), `Préstamos` (formato `PrestamosData` limpio) y todas las rutas `/api/*`.
   - `Simuladores` movido dentro de `web/app/(app)/simuladores/page.tsx`.
   - `UserMenu` corregido para modo oscuro y `BottomNav` móvil con menú **"Más"** para acceder a los 12 módulos y cerrar sesión.
2. **Fase 2 — Usabilidad Core (P1)** — ✅ **Completada**:
   - Sistema de notificaciones `Toast` y `ConfirmDialog` integrados en toda la app.
   - Renombrado inline y alta con nombre en `Presupuesto`; renombrado/eliminación, progreso real y detección de cuota actual en `Préstamos`; selector de año, edición de flujos y gráfico corregido en `Flujo Anual`.
   - `Análisis` con `<ComposedChart>`, `invertTrend` en Deuda y filtros temporales (`6M`, `1A`, `3A`, `Todo`).
   - `Puntos` con grid responsivo estático y valoración estimada en moneda (`equivalencia_dolar`).
   - `Simuladores` conectado a las deudas reales de `cuentas` con Avalancha y Bola de Nieve.
3. **Fase 3 — Nuevos Módulos Clave y Data del Día a Día** — ✅ **Completada**:
   - **Consola de Administración de Usuarios (`/admin` + `/api/admin/users`)**: Gestión de usuarios con Supabase Auth, roles (`admin`, `miembro`, `lectura`), activación/desactivación y matriz de permisos por módulo.
   - **Módulo Día a Día & Flujo de Caja Real (`/flujo-real`)**: Importador multi-sección nativo del CSV del app de gastos (`Gastos`, `Ingresos`, `Budget`, `Transferencias`) con deduplicación, motor de reglas configurables que separa **Inversiones** de **Gastos Reales**, toggle de impuestos de planilla y reclasificación manual en 1 clic.
