-- Dashboard Financiero — Supabase Schema (PostgreSQL)
-- Ejecuta este archivo en el SQL Editor de Supabase: https://app.supabase.com
-- Es 100% idempotente (puedes volver a correrlo para agregar las nuevas tablas sin perder datos).

CREATE TABLE IF NOT EXISTS cuentas (
  id BIGSERIAL PRIMARY KEY,
  categoria TEXT NOT NULL,
  nombre_cuenta TEXT UNIQUE NOT NULL,
  monto_objetivo NUMERIC DEFAULT 0,
  incluir BOOLEAN DEFAULT true,
  ultimo_valor NUMERIC DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS networth (
  id BIGSERIAL PRIMARY KEY,
  fecha DATE UNIQUE NOT NULL,
  ahorro NUMERIC DEFAULT 0,
  inversion NUMERIC DEFAULT 0,
  jubilacion NUMERIC DEFAULT 0,
  deuda NUMERIC DEFAULT 0,
  prestamo NUMERIC DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS flows (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  amount NUMERIC DEFAULT 0,
  frequency TEXT NOT NULL,
  start_date DATE,
  end_date DATE,
  day_of_month INTEGER,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS puntos (
  id BIGSERIAL PRIMARY KEY,
  fecha DATE NOT NULL,
  categoria TEXT NOT NULL,
  valor NUMERIC DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(fecha, categoria)
);

CREATE TABLE IF NOT EXISTS propiedades (
  id BIGSERIAL PRIMARY KEY,
  propiedad TEXT UNIQUE NOT NULL,
  valor_avaluo NUMERIC DEFAULT 0,
  fecha_avaluo DATE,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS config (
  id BIGSERIAL PRIMARY KEY,
  key TEXT UNIQUE NOT NULL,
  value JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Nuevas Tablas: Día a Día / Flujo de Caja Real ───────────────────────────

CREATE TABLE IF NOT EXISTS transacciones (
  id TEXT PRIMARY KEY,
  fecha DATE NOT NULL,
  tipo_origen TEXT NOT NULL,          -- 'gasto' | 'ingreso' | 'transferencia'
  tipo_real TEXT NOT NULL,            -- 'gasto' | 'inversion' | 'ingreso' | 'transferencia'
  categoria TEXT NOT NULL DEFAULT '',
  subcategoria TEXT NOT NULL DEFAULT '',
  monto NUMERIC NOT NULL DEFAULT 0,
  cuenta TEXT DEFAULT '',
  cuenta_destino TEXT DEFAULT '',
  beneficiario TEXT DEFAULT '',
  notas TEXT DEFAULT '',
  device TEXT DEFAULT '',
  clasificacion_manual BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS reglas_clasificacion (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  campo TEXT NOT NULL,                -- 'categoria' | 'subcategoria' | 'cuenta' | 'notas' | 'beneficiario'
  operador TEXT NOT NULL DEFAULT 'equals', -- 'equals' | 'contains'
  patron TEXT NOT NULL,
  tipo_destino TEXT NOT NULL,         -- 'inversion' | 'gasto' | 'transferencia'
  activa BOOLEAN DEFAULT true,
  prioridad INTEGER DEFAULT 10,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Nueva Tabla: Consola de Administración de Usuarios ──────────────────────

CREATE TABLE IF NOT EXISTS user_profiles (
  id UUID PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  nombre TEXT NOT NULL DEFAULT '',
  alias TEXT NOT NULL DEFAULT '',
  rol TEXT NOT NULL DEFAULT 'miembro', -- 'admin' | 'miembro' | 'lectura'
  activo BOOLEAN DEFAULT true,
  permisos JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Índices para consultas rápidas ──────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_networth_fecha ON networth(fecha);
CREATE INDEX IF NOT EXISTS idx_puntos_fecha ON puntos(fecha);
CREATE INDEX IF NOT EXISTS idx_config_key ON config(key);
CREATE INDEX IF NOT EXISTS idx_transacciones_fecha ON transacciones(fecha);
CREATE INDEX IF NOT EXISTS idx_transacciones_tipo_real ON transacciones(tipo_real);
CREATE INDEX IF NOT EXISTS idx_transacciones_categoria ON transacciones(categoria);
CREATE INDEX IF NOT EXISTS idx_user_profiles_email ON user_profiles(email);
