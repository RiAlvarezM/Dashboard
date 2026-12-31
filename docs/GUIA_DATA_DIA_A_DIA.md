# Guía para Cargar Nueva Data del Día a Día

Esta guía explica qué datos soporta el dashboard hoy, cómo puedes pasarme tu data nueva (en el formato que te sea más cómodo) y cómo podemos extender el dashboard para registrar movimientos diarios sin fricción.

---

## 1. ¿Qué data soporta el Dashboard actualmente?

Hoy el sistema gestiona **7 bloques de datos** (tanto en los respaldos locales CSV/JSON como en Supabase):

| Bloque | Archivo Local / Tabla Supabase | Frecuencia típica | Qué incluye |
|---|---|---|---|
| **1. Saldos de Cuentas** | `cuentas.csv` / tabla `cuentas` | Quincenal / Mensual / Semanal | Saldo actual por cuenta (Ahorro, Inversión, Jubilación, Deuda, Préstamos). |
| **2. Histórico de Patrimonio** | `networth_db.csv` / tabla `networth` | Mensual (o por corte) | Totales por categoría en una fecha (`YYYY-MM-DD`). Último registro local: `2026-04-01`. |
| **3. Tarjetas y Servicios del Mes** | `tarjetas.json` / `config.tarjetas` | Semanal / Mensual | Saldos de tarjetas de crédito, servicios (Tigo, IDAAN, Luz) y fechas de corte. |
| **4. Presupuesto Mensual** | `presupuesto.json` / `config.presupuesto` | Cuando cambia | Montos mensuales presupuestados en `ingresos`, `gastos` e `inversiones`. |
| **5. Flujo Anual** | `flows` | Mensual / Puntual | Ingresos, gastos e inversiones recurrentes o puntuales (`weekly`, `biweekly`, `monthly`, `once`). |
| **6. Préstamos / Amortización** | `prestamos.json` / `config.prestamos` | Mensual | Cuotas pagadas, abonos extra a capital, intereses y balance restante. |
| **7. Puntos y Millas** | `puntos` + `puntos.json` | Mensual | Saldos de puntos por tarjeta/aerolínea/hotel en una fecha. |

---

## 2. Requerimiento Clave: Separar Inversiones de Gastos para el Flujo de Caja Real

En el app externo donde llevas los gastos del día a día, **los aportes a inversión se registran como si fueran gastos**. Esto infla el gasto mensual y distorsiona el flujo de caja real.

Para resolverlo en el Dashboard, cada movimiento diario se clasificará en **4 tipos reales**:

| Tipo Real | Qué incluye | Cómo impacta el Flujo de Caja Real |
|---|---|---|
| **Ingreso** | Salarios, alquileres, cashback, dividendos, reembolsos | `+ Ingresos` |
| **Gasto Real** | Consumo y costo de vida (supermercado, hipoteca/interés, servicios, restaurantes, seguros) | `- Gastos Reales` |
| **Inversión** | Aportes que el app marca como gasto pero aumentan patrimonio (EDIOACC, Profuturo, IBKR, Schwab, BAC Objetivo, Criptos, Ahorro Copa, abonos extra a capital) | Se **resta del rubro Gastos** y pasa a `- Inversiones` |
| **Transferencia / Pago TC** *(opcional)* | Pagos entre cuentas propias o pago de tarjeta ya detallado | Excluido del flujo para evitar doble conteo |

### Fórmula del Flujo de Caja Real
```text
Ingresos Totales
(-) Gastos Reales (consumo puro, SIN inversiones)
=================================================
(=) Flujo de Caja Operativo / Excedente Real   -->  Tasa de Ahorro Real (%)
(-) Inversiones (reclasificadas desde gastos)
=================================================
(=) Flujo de Caja Neto (Caja Libre del Mes)
```

### Motor de Reglas de Reclasificación Automática
- Definiremos **reglas configurables** por categoría del app externo, palabra clave o cuenta (ej.: si categoría o descripción contiene `Profuturo`, `EDIOACC`, `IBKR`, `Schwab`, `Objetivo`, `Inversión` → clasificar automáticamente como **Inversión**).
- Al importar o pegar tus movimientos diarios, el sistema aplicará las reglas automáticamente y te permitirá ajustar excepciones manualmente o guardar nuevas reglas en 1 clic.
- Además se incluirá una nueva tabla `transacciones` en Supabase y comparativa **Real vs Presupuesto**.

---

## 3. ¿Cómo puedes pasarme tu data nueva ahora mismo?

No necesitas formatearla de forma rígida — puedes pegarla directamente en el chat o guardar un archivo en el repo usando cualquiera de estos formatos:

### Opción A — Movimientos / Gastos del día a día (texto libre, tabla o CSV)
```text
Fecha, Tipo, Categoría, Descripción, Monto, Cuenta/Tarjeta
2026-12-28, Gasto, Supermercado, Riba Smith, 124.50, BAC - Visa Smartcash
2026-12-29, Gasto, Gasolina, Terpel, 45.00, Global MC - Ricardo
2026-12-30, Ingreso, Alquiler, Pago alquiler 4 Islas, 640.00, Bco General - Ahorro RyG
```

### Opción B — Actualización de saldos de cuentas / tarjetas (corte actual)
```text
Fecha: 2026-12-31
BAC - Ahorro: 2150.00
Interactive Brokers: 3500.00
BAC - Visa Smartcash: 450.25
Global MC - Ricardo: 620.00
...
```

### Opción C — Pegar directo desde Excel / Google Sheets
Puedes copiar y pegar filas directamente (separadas por tabulaciones) — ya sea de amortizaciones, gastos diarios, presupuestos o saldos — y yo me encargo de normalizarlo, validarlo y cargarlo en la estructura correcta.

### Opción D — Archivo externo (`.csv`, `.xlsx`, `.json`)
Puedes colocar el archivo en la carpeta del proyecto (o indicarme su ruta) y decirme qué contiene y si deseas reflejarlo en los archivos locales, en Supabase, o en ambos.

---

## 4. Reglas de Consistencia al Cargar Datos

1. **Fechas**: formato estándar ISO `YYYY-MM-DD` (ej. `2026-12-31`).
2. **Montos**: números positivos (el signo se determina por la categoría o el `tipo`: `Deuda`, `Prestamo`, `Gasto`).
3. **Nombres de cuentas**: mantener coincidencia exacta con `cuentas.csv` / tabla `cuentas` para que `Flujo Mensual` y `Patrimonio` vinculen correctamente los saldos.
4. **Privacidad**: antes de hacer `git push`, confirmar si los archivos con data financiera personal deben quedar solo en Supabase / ignorados en Git.
