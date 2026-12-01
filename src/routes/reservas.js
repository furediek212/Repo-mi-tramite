const express = require('express');
const db = require('../db');
const { wrap, HttpError, entero, validarFecha, texto, ahoraLocal } = require('../util');
const { sedeDe } = require('../auth');
const { crearReserva, disponibilidad, registrarHistorial } = require('../services/reservas');

const r = express.Router();
const METODOS = ['efectivo', 'tarjeta', 'transferencia', 'otro'];
const NOMBRE_METODO = { efectivo: 'efectivo', tarjeta: 'tarjeta', transferencia: 'transferencia', otro: 'otro medio' };
const metodoPago = (v) => {
  if (v === undefined || v === null || v === '') return 'efectivo';
  if (!METODOS.includes(v)) throw new HttpError(400, `metodo_pago debe ser: ${METODOS.join(', ')}`);
  return v;
};
const ESTADOS = ['pendiente', 'confirmada', 'completada', 'cancelada', 'no_asistio'];

async function verificarAccesoCancha(req, canchaId) {
  const { rows } = await db.query('SELECT sede_id FROM canchas WHERE id = $1', [canchaId]);
  if (!rows[0]) throw new HttpError(404, 'Cancha no encontrada');
  sedeDe(req, rows[0].sede_id);
}

// Lista de reservas por rango de fechas (por defecto hoy) y sede.
r.get('/', wrap(async (req, res) => {
  const sede = sedeDe(req, req.query.sede_id);
  const desde = validarFecha(req.query.desde || req.query.fecha || ahoraLocal().fecha, 'desde');
  const hasta = validarFecha(req.query.hasta || desde, 'hasta');
  const estado = req.query.estado && ESTADOS.includes(req.query.estado) ? req.query.estado : null;
  const q = req.query.q ? `%${String(req.query.q).trim()}%` : null;
  const { rows } = await db.query(
    `SELECT r.*, c.nombre AS cancha, c.tipo AS tipo_cancha, c.sede_id, s.nombre AS sede,
            cl.nombre AS cliente, cl.telefono AS cliente_telefono, cl.email AS cliente_email
     FROM reservas r JOIN canchas c ON c.id = r.cancha_id JOIN sedes s ON s.id = c.sede_id
     JOIN clientes cl ON cl.id = r.cliente_id
     WHERE r.inicio >= $1::date AND r.inicio < ($2::date + 1)
       AND ($3::int IS NULL OR c.sede_id = $3) AND ($4::text IS NULL OR r.estado = $4)
       AND ($5::text IS NULL OR cl.nombre ILIKE $5 OR cl.telefono ILIKE $5 OR r.codigo ILIKE $5)
     ORDER BY r.inicio, c.nombre LIMIT 2000`,
    [desde, hasta, sede, estado, q]
  );
  res.json(rows);
}));

const SELECT_RESERVA = `SELECT r.*, c.nombre AS cancha, c.tipo AS tipo_cancha, c.sede_id, s.nombre AS sede,
            cl.nombre AS cliente, cl.telefono AS cliente_telefono, cl.email AS cliente_email
     FROM reservas r JOIN canchas c ON c.id = r.cancha_id JOIN sedes s ON s.id = c.sede_id
     JOIN clientes cl ON cl.id = r.cliente_id`;

// Reservas web por confirmar (de hoy en adelante): la lista de trabajo del coordinador.
r.get('/por-confirmar', wrap(async (req, res) => {
  const sede = sedeDe(req, req.query.sede_id);
  const { rows } = await db.query(
    `${SELECT_RESERVA} WHERE r.estado = 'pendiente' AND r.fin > $1::timestamp AND ($2::int IS NULL OR c.sede_id = $2)
     ORDER BY r.inicio LIMIT 200`, [ahoraLocal().ts, sede]
  );
  res.json(rows);
}));

// Buscar por código (enlace que llega en el WhatsApp del coordinador).
r.get('/codigo/:codigo', wrap(async (req, res) => {
  const { rows } = await db.query(`${SELECT_RESERVA} WHERE r.codigo = $1`, [String(req.params.codigo).toUpperCase().slice(0, 12)]);
  if (!rows[0]) throw new HttpError(404, 'Reserva no encontrada');
  sedeDe(req, rows[0].sede_id);
  res.json(rows[0]);
}));

r.get('/disponibilidad', wrap(async (req, res) => {
  const canchaId = entero(req.query.cancha_id, 'cancha_id');
  await verificarAccesoCancha(req, canchaId);
  res.json(await disponibilidad(canchaId, req.query.fecha));
}));

r.post('/', wrap(async (req, res) => {
  const b = req.body || {};
  const canchaId = entero(b.cancha_id, 'cancha_id');
  await verificarAccesoCancha(req, canchaId);
  const origen = ['mostrador', 'telefono'].includes(b.origen) ? b.origen : 'mostrador';
  const reserva = await crearReserva({
    cancha_id: canchaId, fecha: b.fecha, hora: b.hora, duracion: b.duracion,
    cliente: { nombre: b.nombre, telefono: b.telefono, email: b.email },
    origen, estado: 'confirmada', creado_por: req.user.id, notas: b.notas,
    permitirPasado: req.user.rol === 'admin' && b.permitir_pasado === true,
  });
  if (b.pagado === true) {
    const metodo = metodoPago(b.metodo_pago);
    await db.query('UPDATE reservas SET pagado = true, pagado_en = now(), metodo_pago = $2 WHERE id = $1', [reserva.id, metodo]);
    await registrarHistorial(db, reserva.id, req.user.id, 'pago', `Pagada al reservar (${NOMBRE_METODO[metodo]})`);
  }
  res.status(201).json({ ...reserva, pagado: b.pagado === true });
}));

// Cambiar estado / pago / notas.
r.patch('/:id', wrap(async (req, res) => {
  const id = entero(req.params.id, 'id');
  const { rows: act } = await db.query(
    'SELECT r.*, c.sede_id FROM reservas r JOIN canchas c ON c.id = r.cancha_id WHERE r.id = $1', [id]
  );
  if (!act[0]) throw new HttpError(404, 'Reserva no encontrada');
  sedeDe(req, act[0].sede_id);
  const b = req.body || {};
  if (b.estado !== undefined && !ESTADOS.includes(b.estado)) throw new HttpError(400, 'estado inválido');
  const estado = b.estado ?? null;
  const pagado = typeof b.pagado === 'boolean' ? b.pagado : null;
  const metodo = pagado === true ? metodoPago(b.metodo_pago) : null;
  const cambiaNotas = b.notas !== undefined;
  const notas = cambiaNotas ? texto(b.notas, 'notas', { requerido: false, max: 500 }) : null;
  try {
    const actual = act[0];
    const fila = await db.tx(async (c) => {
      const { rows } = await c.query(
        `UPDATE reservas SET estado = COALESCE($1, estado), pagado = COALESCE($2, pagado),
           notas = CASE WHEN $3::boolean THEN $4 ELSE notas END, actualizado_en = now(),
           -- cobro: al marcar pagada se guarda cuándo y cómo; al desmarcar se borra
           pagado_en = CASE WHEN $2 IS TRUE AND NOT pagado THEN now() WHEN $2 IS FALSE THEN NULL ELSE pagado_en END,
           metodo_pago = CASE WHEN $2 IS TRUE THEN $6 WHEN $2 IS FALSE THEN NULL ELSE metodo_pago END
         WHERE id = $5 RETURNING *`,
        [estado, pagado, cambiaNotas, notas, id, metodo]
      );
      // Historial: quién cambió qué
      if (estado && estado !== actual.estado) await registrarHistorial(c, id, req.user.id, 'estado', `${actual.estado} → ${estado}`);
      if (pagado !== null && pagado !== actual.pagado) await registrarHistorial(c, id, req.user.id, 'pago', pagado ? `Cobrada (${NOMBRE_METODO[metodo]})` : 'Cobro anulado: marcada como NO pagada');
      if (cambiaNotas && notas !== actual.notas) await registrarHistorial(c, id, req.user.id, 'notas', notas || '(notas borradas)');
      return rows[0];
    });
    res.json(fila);
  } catch (e) {
    if (e.code === '23P01') throw new HttpError(409, 'Ese horario ya está ocupado por otra reserva');
    throw e;
  }
}));

r.get('/:id/historial', wrap(async (req, res) => {
  const id = entero(req.params.id, 'id');
  const { rows: act } = await db.query('SELECT c.sede_id FROM reservas r JOIN canchas c ON c.id = r.cancha_id WHERE r.id = $1', [id]);
  if (!act[0]) throw new HttpError(404, 'Reserva no encontrada');
  sedeDe(req, act[0].sede_id);
  const { rows } = await db.query(
    `SELECT h.accion, h.detalle, h.creado_en, COALESCE(u.nombre, 'Cliente (web)') AS usuario
     FROM reservas_historial h LEFT JOIN usuarios u ON u.id = h.usuario_id WHERE h.reserva_id = $1 ORDER BY h.id`, [id]
  );
  res.json(rows);
}));

module.exports = r;
