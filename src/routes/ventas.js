const express = require('express');
const db = require('../db');
const { wrap, HttpError, entero, validarRango, ahoraLocal } = require('../util');
const { sedeDe, requiereAdmin } = require('../auth');
const { moverStock } = require('./inventario');

const r = express.Router();
const METODOS = ['efectivo', 'tarjeta', 'transferencia', 'otro'];

// Registrar venta: descuenta inventario automáticamente.
r.post('/', wrap(async (req, res) => {
  const b = req.body || {};
  const sede_id = sedeDe(req, b.sede_id, { requerida: true });
  if (!METODOS.includes(b.metodo_pago)) throw new HttpError(400, `metodo_pago debe ser: ${METODOS.join(', ')}`);
  if (!Array.isArray(b.items) || !b.items.length) throw new HttpError(400, 'La venta no tiene productos');
  // Agrupar por producto
  const items = new Map();
  for (const it of b.items) {
    const pid = entero(it.producto_id, 'producto_id');
    items.set(pid, (items.get(pid) || 0) + entero(it.cantidad, 'cantidad', { min: 1, max: 10000 }));
  }
  const reservaId = b.reserva_id ? entero(b.reserva_id, 'reserva_id') : null;

  const venta = await db.tx(async (c) => {
    const { rows: prods } = await c.query(
      'SELECT id, nombre, precio_venta, costo, activo FROM productos WHERE id = ANY($1)', [[...items.keys()]]
    );
    if (prods.length !== items.size || prods.some((p) => !p.activo)) throw new HttpError(400, 'Hay productos inválidos o inactivos');
    let total = 0;
    const lineas = prods.map((p) => {
      const cantidad = items.get(p.id);
      const subtotal = Math.round(p.precio_venta * cantidad * 100) / 100;
      total += subtotal;
      return { ...p, cantidad, subtotal };
    });
    let clienteId = null;
    if (reservaId) {
      const { rows } = await c.query(
        'SELECT r.cliente_id, c.sede_id FROM reservas r JOIN canchas c ON c.id = r.cancha_id WHERE r.id = $1', [reservaId]
      );
      if (!rows[0] || rows[0].sede_id !== sede_id) throw new HttpError(400, 'Reserva inválida para esta sede');
      clienteId = rows[0].cliente_id;
    }
    const { rows: [v] } = await c.query(
      `INSERT INTO ventas (sede_id, usuario_id, cliente_id, reserva_id, total, metodo_pago) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [sede_id, req.user.id, clienteId, reservaId, Math.round(total * 100) / 100, b.metodo_pago]
    );
    for (const l of lineas.sort((a, b2) => a.id - b2.id)) { // orden fijo evita bloqueos cruzados
      await c.query(
        `INSERT INTO venta_items (venta_id, producto_id, cantidad, precio_unitario, costo_unitario, subtotal) VALUES ($1,$2,$3,$4,$5,$6)`,
        [v.id, l.id, l.cantidad, l.precio_venta, l.costo, l.subtotal]
      );
      await moverStock(c, { sede_id, producto_id: l.id, cantidad: -l.cantidad, tipo: 'venta', motivo: `Venta #${v.id}`, usuario_id: req.user.id, venta_id: v.id });
    }
    return { ...v, items: lineas.map(({ id, nombre, cantidad, precio_venta, subtotal }) => ({ producto_id: id, nombre, cantidad, precio_unitario: precio_venta, subtotal })) };
  });
  res.status(201).json(venta);
}));

r.get('/', wrap(async (req, res) => {
  const sede = sedeDe(req, req.query.sede_id);
  const { desde, hasta } = validarRango(req.query.desde || ahoraLocal().fecha, req.query.hasta);
  const { rows } = await db.query(
    `SELECT v.*, s.nombre AS sede, u.nombre AS vendedor,
       json_agg(json_build_object('producto', p.nombre, 'cantidad', vi.cantidad, 'subtotal', vi.subtotal) ORDER BY vi.id) AS items
     FROM ventas v JOIN sedes s ON s.id = v.sede_id JOIN usuarios u ON u.id = v.usuario_id
     JOIN venta_items vi ON vi.venta_id = v.id JOIN productos p ON p.id = vi.producto_id
     WHERE v.creado_en >= $1::date AND v.creado_en < ($2::date + 1) AND ($3::int IS NULL OR v.sede_id = $3)
     GROUP BY v.id, s.nombre, u.nombre ORDER BY v.creado_en DESC LIMIT 2000`,
    [desde, hasta, sede]
  );
  res.json(rows);
}));

// Resumen de ingresos: productos + reservas de cancha cobradas, por método de pago, y reservas por cobrar.
r.get('/resumen', wrap(async (req, res) => {
  const sede = sedeDe(req, req.query.sede_id);
  const { desde, hasta } = validarRango(req.query.desde || ahoraLocal().fecha, req.query.hasta);
  const [prod, canchas, cobradas, porCobrar, porDia] = await Promise.all([
    db.query(`SELECT metodo_pago, count(*)::int AS n, COALESCE(sum(total), 0) AS total FROM ventas
              WHERE NOT anulada AND creado_en >= $1::date AND creado_en < ($2::date + 1) AND ($3::int IS NULL OR sede_id = $3)
              GROUP BY metodo_pago`, [desde, hasta, sede]),
    db.query(`SELECT COALESCE(r.metodo_pago, 'otro') AS metodo_pago, count(*)::int AS n, COALESCE(sum(r.precio), 0) AS total
              FROM reservas r JOIN canchas c ON c.id = r.cancha_id
              WHERE r.pagado AND r.pagado_en >= $1::date AND r.pagado_en < ($2::date + 1) AND ($3::int IS NULL OR c.sede_id = $3)
              GROUP BY 1`, [desde, hasta, sede]),
    db.query(`SELECT r.id, r.codigo, r.inicio, r.fin, r.precio, r.pagado_en, r.metodo_pago, r.estado, c.nombre AS cancha, c.tipo AS tipo_cancha,
                     s.nombre AS sede, cl.nombre AS cliente, cl.telefono AS cliente_telefono
              FROM reservas r JOIN canchas c ON c.id = r.cancha_id JOIN sedes s ON s.id = c.sede_id JOIN clientes cl ON cl.id = r.cliente_id
              WHERE r.pagado AND r.pagado_en >= $1::date AND r.pagado_en < ($2::date + 1) AND ($3::int IS NULL OR c.sede_id = $3)
              ORDER BY r.pagado_en DESC LIMIT 500`, [desde, hasta, sede]),
    db.query(`SELECT r.id, r.codigo, r.inicio, r.fin, r.precio, r.estado, r.origen, c.nombre AS cancha, c.tipo AS tipo_cancha,
                     s.nombre AS sede, cl.nombre AS cliente, cl.telefono AS cliente_telefono
              FROM reservas r JOIN canchas c ON c.id = r.cancha_id JOIN sedes s ON s.id = c.sede_id JOIN clientes cl ON cl.id = r.cliente_id
              WHERE NOT r.pagado AND r.estado IN ('pendiente','confirmada','completada')
                AND r.inicio >= $1::date AND r.inicio < ($2::date + 1) AND ($3::int IS NULL OR c.sede_id = $3)
              ORDER BY r.inicio LIMIT 500`, [desde, hasta, sede]),
    // Ingresos por día del rango (productos por fecha de venta, canchas por fecha de cobro)
    db.query(`SELECT d::date::text AS fecha,
                COALESCE((SELECT sum(v.total) FROM ventas v WHERE NOT v.anulada AND v.creado_en >= d AND v.creado_en < d + interval '1 day'
                          AND ($3::int IS NULL OR v.sede_id = $3)), 0) AS productos,
                COALESCE((SELECT sum(r.precio) FROM reservas r JOIN canchas c ON c.id = r.cancha_id WHERE r.pagado
                          AND r.pagado_en >= d AND r.pagado_en < d + interval '1 day' AND ($3::int IS NULL OR c.sede_id = $3)), 0) AS canchas
              FROM generate_series($1::date, $2::date, interval '1 day') AS d ORDER BY d`, [desde, hasta, sede]),
  ]);
  const metodos = {};
  const sumar = (filas, campo) => filas.forEach((f) => {
    metodos[f.metodo_pago] = metodos[f.metodo_pago] || { metodo_pago: f.metodo_pago, productos: 0, canchas: 0, total: 0 };
    metodos[f.metodo_pago][campo] += Number(f.total); metodos[f.metodo_pago].total += Number(f.total);
  });
  sumar(prod.rows, 'productos'); sumar(canchas.rows, 'canchas');
  const tot = (filas) => filas.reduce((a, f) => ({ n: a.n + f.n, total: a.total + Number(f.total) }), { n: 0, total: 0 });
  const p = tot(prod.rows); const c = tot(canchas.rows);
  res.json({
    desde, hasta,
    productos: { ventas: p.n, total: p.total },
    canchas: { reservas: c.n, total: c.total },
    total: p.total + c.total,
    por_metodo: Object.values(metodos).sort((a, b) => b.total - a.total),
    reservas_cobradas: cobradas.rows,
    reservas_por_cobrar: porCobrar.rows,
    por_dia: porDia.rows.map((x) => ({ fecha: x.fecha, productos: Number(x.productos), canchas: Number(x.canchas), total: Number(x.productos) + Number(x.canchas) })),
  });
}));

// Anular venta (solo admin): devuelve el stock.
r.post('/:id/anular', requiereAdmin, wrap(async (req, res) => {
  const id = entero(req.params.id, 'id');
  await db.tx(async (c) => {
    const { rows } = await c.query('SELECT * FROM ventas WHERE id = $1 FOR UPDATE', [id]);
    if (!rows[0]) throw new HttpError(404, 'Venta no encontrada');
    if (rows[0].anulada) throw new HttpError(400, 'La venta ya está anulada');
    await c.query('UPDATE ventas SET anulada = true WHERE id = $1', [id]);
    const { rows: items } = await c.query('SELECT producto_id, cantidad FROM venta_items WHERE venta_id = $1 ORDER BY producto_id', [id]);
    for (const it of items) {
      await moverStock(c, { sede_id: rows[0].sede_id, producto_id: it.producto_id, cantidad: it.cantidad, tipo: 'anulacion',
        motivo: `Anulación venta #${id}`, usuario_id: req.user.id, venta_id: id });
    }
  });
  res.json({ ok: true });
}));

module.exports = r;
