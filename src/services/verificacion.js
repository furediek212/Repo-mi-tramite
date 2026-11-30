// Verificación de reservas web con un código de 6 dígitos enviado por WhatsApp.
const crypto = require('crypto');
const db = require('../db');
const { HttpError } = require('../util');
const wa = require('./whatsapp');
const { registrarHistorial } = require('./reservas');

const MINUTOS = () => Number(process.env.WHATSAPP_MINUTOS_CODIGO || 10); // tiempo para escribir el código
const MAX_INTENTOS = 5;          // intentos fallidos por reserva antes de anularla
const MAX_ENVIOS = 3;            // códigos por reserva (1 + 2 reenvíos)
const ESPERA_REENVIO_SEG = 60;   // tiempo mínimo entre reenvíos
const MAX_CODIGOS_TEL_HORA = 5;  // códigos por celular por hora (evita usar la app para molestar a un número)

const PIMIENTA = process.env.JWT_SECRET || 'dev-secret-cambiar';
const hashCodigo = (reservaId, codigo) => crypto.createHmac('sha256', PIMIENTA).update(`${reservaId}:${codigo}`).digest('hex');
const generarCodigo = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');
const ocultarTel = (t) => '••• ' + String(t).slice(-4);

/** Pasa a 'expirada' las reservas cuyo código venció, liberando la cancha. */
async function expirarVencidas() {
  await db.query(
    `WITH vencidas AS (
       UPDATE reservas r SET estado = 'expirada', actualizado_en = now()
       FROM reservas_verificacion v
       WHERE v.reserva_id = r.id AND r.estado = 'sin_verificar' AND v.expira_en < now()
       RETURNING r.id)
     INSERT INTO reservas_historial (reserva_id, usuario_id, accion, detalle)
     SELECT id, NULL, 'estado', 'sin_verificar → expirada (no se ingresó el código de WhatsApp a tiempo)' FROM vencidas`
  );
}

async function controlarLimiteTelefono(telefono) {
  const { rows } = await db.query(
    `SELECT count(*)::int AS n FROM whatsapp_envios WHERE telefono = $1 AND tipo = 'codigo' AND creado_en > now() - interval '1 hour'`,
    [telefono]
  );
  if (rows[0].n >= MAX_CODIGOS_TEL_HORA) {
    throw new HttpError(429, 'Se enviaron demasiados códigos a este número. Intenta en una hora o llama a la sede.');
  }
}

/** Libera reservas sin verificar anteriores del mismo celular: un número solo puede apartar un horario a la vez. */
async function liberarPendientesDelTelefono(telefono) {
  await db.query(
    `WITH previas AS (
       UPDATE reservas r SET estado = 'expirada', actualizado_en = now()
       FROM clientes cl WHERE cl.id = r.cliente_id AND cl.telefono = $1 AND r.estado = 'sin_verificar'
       RETURNING r.id)
     INSERT INTO reservas_historial (reserva_id, usuario_id, accion, detalle)
     SELECT id, NULL, 'estado', 'sin_verificar → expirada (el cliente inició otra reserva)' FROM previas`,
    [telefono]
  );
}

/** Crea el código para una reserva recién creada y lo envía. Si WhatsApp falla, la reserva se anula. */
async function iniciar(reserva, telefono) {
  const codigo = generarCodigo();
  const { rows: [v] } = await db.query(
    `INSERT INTO reservas_verificacion (reserva_id, codigo_hash, expira_en)
     VALUES ($1, $2, now() + make_interval(mins => $3)) RETURNING expira_en`,
    [reserva.id, hashCodigo(reserva.id, codigo), MINUTOS()]
  );
  try {
    await wa.enviarCodigo(telefono, codigo);
  } catch {
    await db.query(`UPDATE reservas SET estado = 'expirada' WHERE id = $1`, [reserva.id]);
    await registrarHistorial(db, reserva.id, null, 'estado', 'sin_verificar → expirada (no se pudo enviar el WhatsApp)');
    throw new HttpError(502, 'No pudimos enviarte el WhatsApp. Revisa que el número sea correcto y tenga WhatsApp, o llama a la sede.');
  }
  return respuesta(v.expira_en, telefono, codigo);
}

function respuesta(expira, telefono, codigo) {
  const out = { requiere_verificacion: true, expira_en: expira, telefono_oculto: ocultarTel(telefono), minutos: MINUTOS() };
  if (wa.modo() === 'prueba') out.codigo_prueba = codigo; // solo fuera de producción, para pruebas
  return out;
}

async function datosVerificacion(reservaId) {
  const { rows } = await db.query('SELECT *, expira_en < now() AS vencido, extract(epoch FROM now() - ultimo_envio)::int AS seg_desde_envio FROM reservas_verificacion WHERE reserva_id = $1', [reservaId]);
  if (!rows[0]) throw new HttpError(400, 'Esta reserva no requiere verificación');
  return rows[0];
}

/** Comprueba el código. Devuelve el nuevo estado de la reserva. */
async function verificar(reserva, otp) {
  if (reserva.estado !== 'sin_verificar') {
    if (['pendiente', 'confirmada'].includes(reserva.estado)) return reserva.estado; // ya verificada (doble clic)
    throw new HttpError(410, 'Esta reserva ya no está activa. Vuelve a reservar.');
  }
  const v = await datosVerificacion(reserva.id);
  if (v.vencido) { await expirarVencidas(); throw new HttpError(410, 'El código venció y el horario se liberó. Vuelve a reservar.'); }
  const limpio = String(otp || '').replace(/\D/g, '');
  const esperado = Buffer.from(v.codigo_hash, 'hex');
  const recibido = Buffer.from(hashCodigo(reserva.id, limpio), 'hex');
  if (limpio.length !== 6 || !crypto.timingSafeEqual(esperado, recibido)) {
    const { rows: [u] } = await db.query(
      'UPDATE reservas_verificacion SET intentos = intentos + 1 WHERE reserva_id = $1 RETURNING intentos', [reserva.id]
    );
    if (u.intentos >= MAX_INTENTOS) {
      await db.query(`UPDATE reservas SET estado = 'expirada', actualizado_en = now() WHERE id = $1 AND estado = 'sin_verificar'`, [reserva.id]);
      await registrarHistorial(db, reserva.id, null, 'estado', 'sin_verificar → expirada (demasiados códigos incorrectos)');
      throw new HttpError(429, 'Demasiados intentos fallidos. El horario se liberó; vuelve a reservar.');
    }
    throw new HttpError(400, `Código incorrecto. Te quedan ${MAX_INTENTOS - u.intentos} intentos.`);
  }
  const nuevo = process.env.AUTO_CONFIRMAR_WEB === 'true' ? 'confirmada' : 'pendiente';
  await db.tx(async (c) => {
    const { rowCount } = await c.query(
      `UPDATE reservas SET estado = $2, actualizado_en = now() WHERE id = $1 AND estado = 'sin_verificar'`, [reserva.id, nuevo]
    );
    if (!rowCount) throw new HttpError(410, 'Esta reserva ya no está activa. Vuelve a reservar.');
    await c.query('UPDATE reservas_verificacion SET verificada_en = now() WHERE reserva_id = $1', [reserva.id]);
    await registrarHistorial(c, reserva.id, null, 'estado', `sin_verificar → ${nuevo} (celular verificado por WhatsApp)`);
  });
  return nuevo;
}

async function reenviar(reserva, telefono) {
  if (reserva.estado !== 'sin_verificar') throw new HttpError(400, 'Esta reserva ya no necesita código');
  const v = await datosVerificacion(reserva.id);
  if (v.vencido) { await expirarVencidas(); throw new HttpError(410, 'El tiempo se acabó y el horario se liberó. Vuelve a reservar.'); }
  if (v.envios >= MAX_ENVIOS) throw new HttpError(429, 'Ya te enviamos el máximo de códigos para esta reserva');
  if (v.seg_desde_envio < ESPERA_REENVIO_SEG) throw new HttpError(429, `Espera ${ESPERA_REENVIO_SEG - v.seg_desde_envio} segundos para pedir otro código`);
  await controlarLimiteTelefono(telefono);
  const codigo = generarCodigo();
  const { rows: [n] } = await db.query(
    `UPDATE reservas_verificacion SET codigo_hash = $2, intentos = 0, envios = envios + 1, ultimo_envio = now(),
       expira_en = now() + make_interval(mins => $3) WHERE reserva_id = $1 RETURNING expira_en`,
    [reserva.id, hashCodigo(reserva.id, codigo), MINUTOS()]
  );
  try { await wa.enviarCodigo(telefono, codigo); } catch {
    throw new HttpError(502, 'No pudimos enviarte el WhatsApp. Intenta de nuevo en un momento o llama a la sede.');
  }
  return respuesta(n.expira_en, telefono, codigo);
}

/** Aviso por WhatsApp del estado de la reserva (no bloquea la respuesta al usuario). */
function avisarEstado(reservaId) {
  if (!wa.verificacionActiva()) return;
  db.query(
    `SELECT r.codigo, r.estado, r.inicio, cl.nombre, cl.telefono, c.nombre AS cancha, s.nombre AS sede
     FROM reservas r JOIN clientes cl ON cl.id = r.cliente_id JOIN canchas c ON c.id = r.cancha_id JOIN sedes s ON s.id = c.sede_id
     WHERE r.id = $1`, [reservaId]
  ).then(({ rows: [r] }) => {
    if (!r) return;
    const textos = { pendiente: 'recibida y pendiente de confirmación por la sede', confirmada: 'CONFIRMADA' };
    if (!textos[r.estado]) return;
    const fecha = new Date(r.inicio.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
    return wa.enviarAviso(r.telefono, {
      nombre: r.nombre.split(' ')[0], estado: textos[r.estado], sede: r.sede, cancha: r.cancha,
      fecha, hora: r.inicio.slice(11, 16), codigo: r.codigo,
    });
  }).catch((e) => console.error('[WhatsApp] aviso:', e.message));
}

module.exports = { iniciar, verificar, reenviar, expirarVencidas, controlarLimiteTelefono, liberarPendientesDelTelefono, avisarEstado };
