# Checklist de Revisión y QA

Usa este checklist cada vez que revises el repositorio o después de aplicar las mejoras de [`REVISION_USABILIDAD.md`](./REVISION_USABILIDAD.md).

---

## 1. Configuración y Arranque
- [ ] `web/.env.local` configurado con `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- [ ] `web/node_modules` instalado (`cd web && npm install`).
- [ ] `npm run build` y `npx tsc --noEmit` finalizan sin errores.
- [ ] `npm run lint` sin errores críticos.
- [ ] Esquema de `web/db/schema-supabase.sql` aplicado en Supabase.

---

## 2. Autenticación y Navegación
- [ ] Usuario no autenticado es redirigido a `/auth`.
- [ ] Inicio de sesión y cierre de sesión funcionan correctamente.
- [ ] `UserMenu` es legible en modo oscuro y muestra el email/nombre correcto.
- [ ] En **Desktop**, todas las secciones del Sidebar navegan correctamente y resaltan la ruta activa.
- [ ] En **Móvil (< 1024px)**, se puede acceder a **todas** las pantallas (incluyendo Flujo Mensual, Simuladores, Puntos y Configuración) y cerrar sesión.
- [ ] `/simuladores` conserva el Sidebar, el BottomNav y la protección de autenticación.

---

## 3. Pruebas de Persistencia (Guardar + Recargar Página)
> **Regla de oro:** Después de cada guardado, recarga con `Cmd+R` / `F5` y confirma que el cambio persiste.

- [ ] **Patrimonio**: Actualizar saldo de una cuenta y guardar → persiste en `cuentas` y aparece el nuevo corte en `networth`.
- [ ] **Patrimonio**: Eliminar un registro del historial pide confirmación y desaparece sin recargar manualmente.
- [ ] **Configuración**: Crear, editar y desactivar una cuenta → persiste al recargar y se refleja en Patrimonio.
- [ ] **Configuración**: Editar propiedades y vehículos → actualiza el cálculo de Patrimonio.
- [ ] **Configuración**: Editar perfil (moneda, año de nacimiento, defaults de jubilación) → persiste y se aplica en Jubilación.
- [ ] **Presupuesto**: Agregar ítem, renombrarlo, cambiar monto, eliminarlo y guardar → persiste al recargar.
- [ ] **Flujo Anual**: Crear, editar y eliminar un flujo → persiste y recalcula el gráfico y tabla mensual.
- [ ] **Flujo Mensual**: Actualizar saldos de tarjetas y servicios → persiste **sin borrar** `fuentes_disponible`.
- [ ] **Préstamos**: Crear préstamo, renombrarlo, importar filas de Excel y guardar → recarga correctamente sin error.
- [ ] **Puntos**: Registrar una nueva fecha de puntos → aparece en el historial y gráfico inmediatamente.

---

## 4. Validación de Cálculos y Gráficas
- [ ] **Análisis**: El gráfico "Patrimonio vs Préstamos" muestra ambas series (Área de Patrimonio + Línea de Préstamos).
- [ ] **Análisis**: El aumento de Deuda se muestra en rojo (tendencia negativa) y su reducción en verde.
- [ ] **Patrimonio**: El valor de vehículos históricos coincide entre Análisis, tabla de Patrimonio y exportación CSV.
- [ ] **Flujo Mensual**: El toggle "Consolidar vía Banesco" funciona (y no falla si falta Banesco).
- [ ] **Flujo Anual**: La suma anual de Ingresos - Gastos - Inversiones coincide con Flujo Neto y Acumulado.
- [ ] **Presupuesto**: Con ingresos en `0`, no aparecen `NaN%` ni `Infinity%`.
- [ ] **Puntos**: Se muestra correctamente el valor estimado en dinero usando `equivalencia_dolar`.

---

## 5. Limpieza y Seguridad
- [ ] `.env.local` nunca aparece en `git status`.
- [ ] No hay claves privadas (`SUPABASE_SERVICE_KEY`) en el código o historial reciente.
- [ ] Archivos temporales (`web/scratch.txt`, `web/test-*.mjs`, etc.) eliminados o archivados.
