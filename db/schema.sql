-- =====================================================================
-- Canchas Control - Esquema de base de datos (PostgreSQL 13+)
-- Idempotente: se puede ejecutar varias veces sin perder datos.
-- =====================================================================
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ---------- Sedes ----------
CREATE TABLE IF NOT EXISTS sedes (
  id              SERIAL PRIMARY KEY,
  nombre          TEXT NOT NULL UNIQUE,
  direccion       TEXT,
  telefono        TEXT,
  hora_apertura   SMALLINT NOT NULL DEFAULT 8  CHECK (hora_apertura BETWEEN 0 AND 23),
  hora_cierre     SMALLINT NOT NULL DEFAULT 23 CHECK (hora_cierre BETWEEN 1 AND 24),
  activa          BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (hora_cierre > hora_apertura)
);

-- ---------- Canchas ----------
CREATE TABLE IF NOT EXISTS canchas (
  id            SERIAL PRIMARY KEY,
  sede_id       INT NOT NULL REFERENCES sedes(id),
  nombre        TEXT NOT NULL,
  tipo          TEXT NOT NULL CHECK (tipo IN ('F5','F8')),
  precio_hora   NUMERIC(12,2) NOT NULL CHECK (precio_hora >= 0),
  activa        BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (sede_id, nombre)
);

-- ---------- Usuarios (empleados) ----------
-- rol admin: acceso total a todas las sedes.
-- rol operador: opera la sede asignada (reservas, ventas, inventario).
CREATE TABLE IF NOT EXISTS usuarios (
  id             SERIAL PRIMARY KEY,
  nombre         TEXT NOT NULL,
  email          TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  rol            TEXT NOT NULL CHECK (rol IN ('admin','operador')),
  sede_id        INT REFERENCES sedes(id),
  activo         BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (rol = 'admin' OR sede_id IS NOT NULL)
);

-- ---------- Clientes (quienes reservan / compran) ----------
CREATE TABLE IF NOT EXISTS clientes (
  id         SERIAL PRIMARY KEY,
  nombre     TEXT NOT NULL,
  telefono   TEXT NOT NULL UNIQUE,
  email      TEXT,
  creado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- Reservas ----------
-- inicio/fin en hora local de la sede. La restricción EXCLUDE impide
-- reservas solapadas en la misma cancha (salvo canceladas).
CREATE TABLE IF NOT EXISTS reservas (
  id           SERIAL PRIMARY KEY,
  codigo       TEXT NOT NULL UNIQUE,
  cancha_id    INT NOT NULL REFERENCES canchas(id),
  cliente_id   INT NOT NULL REFERENCES clientes(id),
  inicio       TIMESTAMP NOT NULL,
  fin          TIMESTAMP NOT NULL,
  estado       TEXT NOT NULL DEFAULT 'pendiente'
               CHECK (estado IN ('pendiente','confirmada','completada','cancelada','no_asistio')),
  precio       NUMERIC(12,2) NOT NULL CHECK (precio >= 0),
  pagado       BOOLEAN NOT NULL DEFAULT FALSE,
  origen       TEXT NOT NULL DEFAULT 'mostrador' CHECK (origen IN ('web','mostrador','telefono')),
  notas        TEXT,
  creado_por   INT REFERENCES usuarios(id),
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (fin > inicio)
);
DO $$ BEGIN
  ALTER TABLE reservas ADD CONSTRAINT reservas_sin_solape
    EXCLUDE USING gist (cancha_id WITH =, tsrange(inicio, fin, '[)') WITH &&)
    WHERE (estado NOT IN ('cancelada','no_asistio'));
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS reservas_inicio_idx ON reservas (inicio);
-- Cobro de la cancha (v1.3): se declaran aquí porque la vista bi.reservas las usa
ALTER TABLE reservas ADD COLUMN IF NOT EXISTS pagado_en TIMESTAMPTZ;
ALTER TABLE reservas ADD COLUMN IF NOT EXISTS metodo_pago TEXT;

-- ---------- Catálogo de productos (global para todas las sedes) ----------
CREATE TABLE IF NOT EXISTS productos (
  id            SERIAL PRIMARY KEY,
  sku           TEXT NOT NULL UNIQUE,
  nombre        TEXT NOT NULL,
  categoria     TEXT NOT NULL DEFAULT 'General',
  precio_venta  NUMERIC(12,2) NOT NULL CHECK (precio_venta >= 0),
  costo         NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (costo >= 0),
  activo        BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- Stock por sede ----------
CREATE TABLE IF NOT EXISTS inventario (
  sede_id       INT NOT NULL REFERENCES sedes(id),
  producto_id   INT NOT NULL REFERENCES productos(id),
  stock         INT NOT NULL DEFAULT 0 CHECK (stock >= 0),
  stock_minimo  INT NOT NULL DEFAULT 0 CHECK (stock_minimo >= 0),
  PRIMARY KEY (sede_id, producto_id)
);

-- ---------- Ventas ----------
CREATE TABLE IF NOT EXISTS ventas (
  id           SERIAL PRIMARY KEY,
  sede_id      INT NOT NULL REFERENCES sedes(id),
  usuario_id   INT NOT NULL REFERENCES usuarios(id),
  cliente_id   INT REFERENCES clientes(id),
  reserva_id   INT REFERENCES reservas(id),
  total        NUMERIC(12,2) NOT NULL CHECK (total >= 0),
  metodo_pago  TEXT NOT NULL CHECK (metodo_pago IN ('efectivo','tarjeta','transferencia','otro')),
  anulada      BOOLEAN NOT NULL DEFAULT FALSE,
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ventas_fecha_idx ON ventas (creado_en);

CREATE TABLE IF NOT EXISTS venta_items (
  id               SERIAL PRIMARY KEY,
  venta_id         INT NOT NULL REFERENCES ventas(id) ON DELETE CASCADE,
  producto_id      INT NOT NULL REFERENCES productos(id),
  cantidad         INT NOT NULL CHECK (cantidad > 0),
  precio_unitario  NUMERIC(12,2) NOT NULL,
  costo_unitario   NUMERIC(12,2) NOT NULL DEFAULT 0,
  subtotal         NUMERIC(12,2) NOT NULL
);

-- ---------- Movimientos de inventario (kardex) ----------
-- cantidad es con signo: positiva = entra, negativa = sale.
CREATE TABLE IF NOT EXISTS movimientos_inventario (
  id            SERIAL PRIMARY KEY,
  sede_id       INT NOT NULL REFERENCES sedes(id),
  producto_id   INT NOT NULL REFERENCES productos(id),
  tipo          TEXT NOT NULL CHECK (tipo IN ('entrada','salida','venta','ajuste','anulacion')),
  cantidad      INT NOT NULL CHECK (cantidad <> 0),
  stock_resultante INT NOT NULL,
  motivo        TEXT,
  venta_id      INT REFERENCES ventas(id),
  usuario_id    INT NOT NULL REFERENCES usuarios(id),
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS movimientos_fecha_idx ON movimientos_inventario (creado_en);

-- =====================================================================
-- Capa BI: vistas planas listas para Power BI / Excel / Looker, etc.
-- =====================================================================
CREATE SCHEMA IF NOT EXISTS bi;

CREATE OR REPLACE VIEW bi.reservas AS
SELECT r.id AS reserva_id, r.codigo, s.id AS sede_id, s.nombre AS sede,
       c.id AS cancha_id, c.nombre AS cancha, c.tipo AS tipo_cancha,
       r.inicio::date AS fecha, r.inicio, r.fin,
       EXTRACT(HOUR FROM r.inicio)::int AS hora,
       EXTRACT(ISODOW FROM r.inicio)::int AS dia_semana,
       ROUND(EXTRACT(EPOCH FROM (r.fin - r.inicio)) / 3600.0, 2) AS horas,
       r.estado, r.precio, r.pagado, r.origen,
       cl.id AS cliente_id, cl.nombre AS cliente, cl.telefono AS cliente_telefono,
       u.nombre AS creado_por, r.creado_en, r.pagado_en, r.metodo_pago AS metodo_pago_cancha
FROM reservas r
JOIN canchas c ON c.id = r.cancha_id
JOIN sedes s ON s.id = c.sede_id
JOIN clientes cl ON cl.id = r.cliente_id
LEFT JOIN usuarios u ON u.id = r.creado_por;

CREATE OR REPLACE VIEW bi.ventas_detalle AS
SELECT v.id AS venta_id, vi.id AS item_id, v.creado_en AS fecha_hora,
       v.creado_en::date AS fecha, s.id AS sede_id, s.nombre AS sede,
       p.id AS producto_id, p.sku, p.nombre AS producto, p.categoria,
       vi.cantidad, vi.precio_unitario, vi.costo_unitario, vi.subtotal,
       vi.subtotal - vi.cantidad * vi.costo_unitario AS margen,
       v.metodo_pago, v.anulada, u.nombre AS vendedor, v.reserva_id
FROM ventas v
JOIN venta_items vi ON vi.venta_id = v.id
JOIN productos p ON p.id = vi.producto_id
JOIN sedes s ON s.id = v.sede_id
JOIN usuarios u ON u.id = v.usuario_id;

CREATE OR REPLACE VIEW bi.inventario_actual AS
SELECT s.id AS sede_id, s.nombre AS sede, p.id AS producto_id, p.sku,
       p.nombre AS producto, p.categoria, i.stock, i.stock_minimo,
       (i.stock <= i.stock_minimo) AS bajo_minimo,
       p.costo, p.precio_venta, i.stock * p.costo AS valor_costo
FROM inventario i
JOIN sedes s ON s.id = i.sede_id
JOIN productos p ON p.id = i.producto_id;

CREATE OR REPLACE VIEW bi.movimientos_inventario AS
SELECT m.id AS movimiento_id, m.creado_en AS fecha_hora, m.creado_en::date AS fecha,
       s.id AS sede_id, s.nombre AS sede, p.id AS producto_id, p.sku,
       p.nombre AS producto, p.categoria, m.tipo, m.cantidad, m.stock_resultante,
       m.motivo, m.venta_id, u.nombre AS usuario
FROM movimientos_inventario m
JOIN sedes s ON s.id = m.sede_id
JOIN productos p ON p.id = m.producto_id
JOIN usuarios u ON u.id = m.usuario_id;

CREATE OR REPLACE VIEW bi.canchas AS
SELECT c.id AS cancha_id, c.nombre AS cancha, c.tipo AS tipo_cancha, c.precio_hora, c.activa,
       s.id AS sede_id, s.nombre AS sede, s.hora_apertura, s.hora_cierre
FROM canchas c JOIN sedes s ON s.id = c.sede_id;

-- =====================================================================
-- Seguridad y auditoría (agregado en v1.1; seguro de ejecutar varias veces)
-- =====================================================================
-- sesion_version: al subirla se invalidan de inmediato todas las sesiones del usuario
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS sesion_version INT NOT NULL DEFAULT 0;
-- Fecha en que el cliente aceptó la política de tratamiento de datos (Habeas Data)
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS acepto_datos_en TIMESTAMPTZ;

-- Historial de cambios de cada reserva: quién hizo qué y cuándo
CREATE TABLE IF NOT EXISTS reservas_historial (
  id          SERIAL PRIMARY KEY,
  reserva_id  INT NOT NULL REFERENCES reservas(id) ON DELETE CASCADE,
  usuario_id  INT REFERENCES usuarios(id),          -- NULL = el propio cliente desde la web
  accion      TEXT NOT NULL,                         -- creada, estado, pago, notas
  detalle     TEXT,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reservas_historial_reserva_idx ON reservas_historial (reserva_id);

CREATE OR REPLACE VIEW bi.reservas_historial AS
SELECT h.id AS evento_id, h.reserva_id, r.codigo, s.id AS sede_id, s.nombre AS sede, h.accion, h.detalle,
       COALESCE(u.nombre, 'Cliente (web)') AS usuario, h.creado_en AS fecha_hora, h.creado_en::date AS fecha
FROM reservas_historial h
JOIN reservas r ON r.id = h.reserva_id
JOIN canchas c ON c.id = r.cancha_id
JOIN sedes s ON s.id = c.sede_id
LEFT JOIN usuarios u ON u.id = h.usuario_id;

-- =====================================================================
-- Avisos al coordinador de cada sede por WhatsApp (v1.2)
-- =====================================================================
-- Celulares que reciben el aviso de cada reserva web de la sede (uno o varios, separados por coma)
ALTER TABLE sedes ADD COLUMN IF NOT EXISTS whatsapp_avisos TEXT;

-- Registro de cada mensaje enviado (control de costos y diagnóstico)
CREATE TABLE IF NOT EXISTS whatsapp_envios (
  id          SERIAL PRIMARY KEY,
  telefono    TEXT NOT NULL,
  tipo        TEXT NOT NULL,                 -- nueva_reserva
  reserva_id  INT REFERENCES reservas(id) ON DELETE SET NULL,
  ok          BOOLEAN NOT NULL,
  error       TEXT,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS whatsapp_envios_fecha_idx ON whatsapp_envios (creado_en);

-- =====================================================================
-- v1.3: Contenido (marca e imágenes), tarifas por franja y cobro de reservas
-- =====================================================================
-- Configuración editable desde el panel (nombre, color, textos de la página, datos legales...)
CREATE TABLE IF NOT EXISTS configuracion (
  clave           TEXT PRIMARY KEY,
  valor           JSONB NOT NULL,
  actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_por INT REFERENCES usuarios(id)
);

-- Imágenes guardadas en la base (sobreviven a reinicios del servidor y entran en los respaldos)
CREATE TABLE IF NOT EXISTS imagenes (
  id          SERIAL PRIMARY KEY,
  tipo        TEXT NOT NULL CHECK (tipo IN ('logo','portada','galeria','cancha')),
  cancha_id   INT REFERENCES canchas(id) ON DELETE CASCADE,
  titulo      TEXT,
  orden       INT NOT NULL DEFAULT 0,
  mime        TEXT NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
  datos       BYTEA NOT NULL,
  bytes       INT NOT NULL,
  creado_por  INT REFERENCES usuarios(id),
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (tipo <> 'cancha' OR cancha_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS imagenes_tipo_idx ON imagenes (tipo, cancha_id, orden);

-- Tarifas por franja: precio por hora según sede, tipo de cancha, días de la semana y horario.
-- dias: 1=lunes ... 7=domingo (ISO). Minutos desde las 00:00 (inicio incluido, fin excluido).
-- Si una sede tiene franjas para un tipo de cancha, SOLO se puede reservar dentro de ellas.
CREATE TABLE IF NOT EXISTS tarifas (
  id           SERIAL PRIMARY KEY,
  sede_id      INT NOT NULL REFERENCES sedes(id) ON DELETE CASCADE,
  tipo         TEXT NOT NULL CHECK (tipo IN ('F5','F8')),
  nombre       TEXT,
  dias         SMALLINT[] NOT NULL CHECK (array_length(dias, 1) > 0 AND dias <@ ARRAY[1,2,3,4,5,6,7]::smallint[]),
  min_inicio   SMALLINT NOT NULL CHECK (min_inicio BETWEEN 0 AND 1410 AND min_inicio % 30 = 0),
  min_fin      SMALLINT NOT NULL CHECK (min_fin BETWEEN 30 AND 1440 AND min_fin % 30 = 0),
  precio_hora  NUMERIC(12,2) NOT NULL CHECK (precio_hora >= 0),
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (min_fin > min_inicio)
);
CREATE INDEX IF NOT EXISTS tarifas_sede_idx ON tarifas (sede_id, tipo);

-- Cobro de la reserva: cuándo y cómo se pagó la cancha (para el cuadre de caja)
DO $$ BEGIN
  ALTER TABLE reservas ADD CONSTRAINT reservas_metodo_pago_check
    CHECK (metodo_pago IS NULL OR metodo_pago IN ('efectivo','tarjeta','transferencia','otro'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- Reservas ya marcadas como pagadas antes de esta versión: se toma la última actualización como fecha de pago
UPDATE reservas SET pagado_en = actualizado_en WHERE pagado AND pagado_en IS NULL;
CREATE INDEX IF NOT EXISTS reservas_pagado_en_idx ON reservas (pagado_en);

-- BI: ingresos unificados (productos + canchas) para cuadre de caja y reportes
CREATE OR REPLACE VIEW bi.ingresos AS
SELECT v.creado_en AS fecha_hora, v.creado_en::date AS fecha, s.id AS sede_id, s.nombre AS sede,
       'producto'::text AS concepto, 'Venta #' || v.id AS referencia, v.total AS monto, v.metodo_pago,
       u.nombre AS usuario
FROM ventas v JOIN sedes s ON s.id = v.sede_id JOIN usuarios u ON u.id = v.usuario_id
WHERE NOT v.anulada
UNION ALL
SELECT r.pagado_en, r.pagado_en::date, s.id, s.nombre, 'cancha', 'Reserva ' || r.codigo || ' · ' || c.nombre,
       r.precio, COALESCE(r.metodo_pago, 'otro'), NULL
FROM reservas r JOIN canchas c ON c.id = r.cancha_id JOIN sedes s ON s.id = c.sede_id
WHERE r.pagado AND r.pagado_en IS NOT NULL;
