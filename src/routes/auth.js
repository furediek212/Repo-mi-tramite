const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const { wrap, HttpError, texto } = require('../util');
const { firmar, requiereLogin } = require('../auth');

const r = express.Router();
const HASH_FALSO = bcrypt.hashSync('contraseña-inexistente', 10);
// Además del límite por IP, máximo 10 intentos FALLIDOS por cuenta cada 15 minutos.
const limiteCuenta = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => 'cuenta:' + String(req.body?.email || '').trim().toLowerCase().slice(0, 160),
  message: { error: 'Demasiados intentos fallidos para esta cuenta. Espera 15 minutos.' },
});
const limiteLogin = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, message: { error: 'Demasiados intentos, espera unos minutos' } });

r.post('/login', limiteLogin, limiteCuenta, wrap(async (req, res) => {
  const email = texto(req.body?.email, 'email').toLowerCase();
  const { rows } = await db.query(
    `SELECT u.*, s.nombre AS sede FROM usuarios u LEFT JOIN sedes s ON s.id = u.sede_id WHERE u.email = $1`, [email]
  );
  const u = rows[0];
  // Se compara siempre (aunque el email no exista) para no revelar por tiempo de respuesta qué emails existen.
  const ok = await bcrypt.compare(String(req.body?.password || '').slice(0, 72), u?.password_hash || HASH_FALSO);
  if (!u || !u.activo || !ok) {
    throw new HttpError(401, 'Email o contraseña incorrectos');
  }
  res.json({ token: firmar(u), usuario: { id: u.id, nombre: u.nombre, email: u.email, rol: u.rol, sede_id: u.sede_id, sede: u.sede } });
}));

r.get('/me', requiereLogin, wrap(async (req, res) => {
  const { rows } = await db.query(
    `SELECT u.id, u.nombre, u.email, u.rol, u.sede_id, s.nombre AS sede FROM usuarios u
     LEFT JOIN sedes s ON s.id = u.sede_id WHERE u.id = $1 AND u.activo`, [req.user.id]
  );
  if (!rows[0]) throw new HttpError(401, 'Usuario inactivo');
  // indicativo del país para armar enlaces de WhatsApp al cliente desde el panel
  res.json({ ...rows[0], whatsapp_pais: String(process.env.WHATSAPP_PAIS || '57').replace(/\D/g, '') });
}));

r.post('/password', requiereLogin, wrap(async (req, res) => {
  const { actual, nueva } = req.body || {};
  if (!nueva || String(nueva).length < 8) throw new HttpError(400, 'La nueva contraseña debe tener al menos 8 caracteres');
  if (String(nueva).length > 72) throw new HttpError(400, 'La contraseña es demasiado larga');
  const { rows } = await db.query('SELECT password_hash FROM usuarios WHERE id = $1', [req.user.id]);
  if (!rows[0] || !(await bcrypt.compare(String(actual || ''), rows[0].password_hash))) {
    throw new HttpError(400, 'La contraseña actual no es correcta');
  }
  // Cambiar la contraseña cierra las sesiones abiertas en otros dispositivos; esta recibe una nueva.
  const { rows: [u] } = await db.query(
    'UPDATE usuarios SET password_hash = $1, sesion_version = sesion_version + 1 WHERE id = $2 RETURNING id, sesion_version',
    [await bcrypt.hash(String(nueva), 10), req.user.id]
  );
  res.json({ ok: true, token: firmar(u) });
}));

module.exports = r;
