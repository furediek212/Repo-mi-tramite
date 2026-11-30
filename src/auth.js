const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const db = require('./db');
const { HttpError } = require('./util');

const SECRET = (() => {
  const s = process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production' && (!s || s.length < 32)) {
    throw new Error('JWT_SECRET es obligatorio en producción y debe tener al menos 32 caracteres');
  }
  if (s) return s;
  // Sin JWT_SECRET (desarrollo): secreto aleatorio por proceso. Nunca un valor fijo conocido,
  // porque con él cualquiera podría fabricar una sesión de administrador.
  console.warn('⚠ JWT_SECRET no definido: se usa uno aleatorio (las sesiones se cierran al reiniciar).');
  return require('crypto').randomBytes(48).toString('hex');
})();

function firmar(u) {
  return jwt.sign({ id: u.id, v: u.sesion_version ?? 0 }, SECRET, { expiresIn: '12h', algorithm: 'HS256' });
}

/**
 * Verifica la sesión contra la base de datos en CADA petición:
 * - si el usuario fue desactivado, o se le cambió rol, sede o contraseña, la sesión deja de valer al instante;
 * - rol y sede se toman siempre de la base de datos, nunca del token.
 */
async function usuarioDeToken(token) {
  let payload;
  try { payload = jwt.verify(token, SECRET, { algorithms: ['HS256'] }); } catch { return null; }
  const { rows } = await db.query(
    'SELECT id, nombre, rol, sede_id, activo, sesion_version FROM usuarios WHERE id = $1', [payload.id]
  );
  const u = rows[0];
  if (!u || !u.activo || u.sesion_version !== payload.v) return null;
  return { id: u.id, nombre: u.nombre, rol: u.rol, sede_id: u.sede_id };
}

async function requiereLogin(req, _res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return next(new HttpError(401, 'Debes iniciar sesión'));
  try {
    const u = await usuarioDeToken(token);
    if (!u) return next(new HttpError(401, 'Sesión expirada o cerrada, ingresa de nuevo'));
    req.user = u;
    next();
  } catch (e) { next(e); }
}

function requiereAdmin(req, _res, next) {
  if (req.user?.rol !== 'admin') return next(new HttpError(403, 'Solo administradores'));
  next();
}

/**
 * Determina la sede sobre la que opera la petición.
 * - operador: siempre su sede (si pide otra -> 403).
 * - admin: la sede pedida, o null = todas.
 */
function sedeDe(req, valor, { requerida = false } = {}) {
  const pedida = valor === undefined || valor === null || valor === '' ? null : Number(valor);
  if (pedida !== null && !Number.isInteger(pedida)) throw new HttpError(400, 'sede_id inválido');
  if (req.user.rol === 'operador') {
    if (pedida !== null && pedida !== req.user.sede_id) throw new HttpError(403, 'No tienes acceso a esa sede');
    return req.user.sede_id;
  }
  if (requerida && pedida === null) throw new HttpError(400, 'sede_id es obligatorio');
  return pedida;
}

function compararSeguro(a, b) {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

module.exports = { firmar, requiereLogin, requiereAdmin, sedeDe, compararSeguro, usuarioDeToken };
