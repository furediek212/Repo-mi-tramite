// Envío de mensajes por WhatsApp usando la API oficial de Meta (WhatsApp Cloud API).
//
// Modos (variable WHATSAPP_MODO):
//   meta        -> envía de verdad. Requiere WHATSAPP_TOKEN y WHATSAPP_PHONE_ID.
//   prueba      -> no envía nada: escribe el mensaje en la consola del servidor y devuelve el código
//                  en la respuesta para poder probar. Prohibido en producción.
//   desactivado -> las reservas web no piden código (comportamiento anterior).
// Si no se define: 'meta' si hay WHATSAPP_TOKEN; si no, 'prueba' fuera de producción y 'desactivado' en producción.
const db = require('../db');

const API = 'https://graph.facebook.com/v21.0';

function modo() {
  const m = (process.env.WHATSAPP_MODO || '').toLowerCase();
  if (['meta', 'prueba', 'desactivado'].includes(m)) return m;
  if (process.env.WHATSAPP_TOKEN) return 'meta';
  return process.env.NODE_ENV === 'production' ? 'desactivado' : 'prueba';
}

function validarConfiguracion() {
  const m = modo();
  if (m === 'prueba' && process.env.NODE_ENV === 'production') {
    throw new Error('WHATSAPP_MODO=prueba no está permitido en producción');
  }
  if (m === 'meta' && (!process.env.WHATSAPP_TOKEN || !process.env.WHATSAPP_PHONE_ID)) {
    throw new Error('Para WHATSAPP_MODO=meta define WHATSAPP_TOKEN y WHATSAPP_PHONE_ID');
  }
  return m;
}

const verificacionActiva = () => modo() !== 'desactivado';

/** Convierte el celular guardado al formato internacional que pide WhatsApp (solo dígitos, con indicativo). */
function formatoInternacional(tel) {
  const pais = String(process.env.WHATSAPP_PAIS || '57').replace(/\D/g, '');
  const d = String(tel || '').replace(/\D/g, '');
  if (String(tel).trim().startsWith('+')) return d;
  if (d.length === 10) return pais + d;          // número nacional (ej. 300 123 4567 en Colombia)
  return d;
}

async function registrar(telefono, tipo, ok, error) {
  try {
    await db.query('INSERT INTO whatsapp_envios (telefono, tipo, ok, error) VALUES ($1,$2,$3,$4)',
      [telefono, tipo, ok, error ? String(error).slice(0, 500) : null]);
  } catch { /* el registro nunca debe tumbar el envío */ }
}

async function enviarPlantilla(telefono, plantilla, parametros, { codigoBoton = null } = {}) {
  const to = formatoInternacional(telefono);
  const components = [{ type: 'body', parameters: parametros.map((t) => ({ type: 'text', text: String(t ?? '') })) }];
  // Las plantillas de "autenticación" de Meta llevan un botón "Copiar código" que también recibe el código.
  if (codigoBoton) components.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: codigoBoton }] });
  const res = await fetch(`${API}/${encodeURIComponent(process.env.WHATSAPP_PHONE_ID)}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp', to, type: 'template',
      template: { name: plantilla, language: { code: process.env.WHATSAPP_IDIOMA || 'es' }, components },
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    const cuerpo = await res.text().catch(() => '');
    throw new Error(`WhatsApp API ${res.status}: ${cuerpo.slice(0, 300)}`);
  }
}

/** Envía el código de verificación. Lanza error si no se pudo enviar. */
async function enviarCodigo(telefono, codigo) {
  const m = modo();
  if (m === 'prueba') {
    console.log(`[WhatsApp PRUEBA] Para ${formatoInternacional(telefono)}: tu código de reserva es ${codigo}`);
    await registrar(telefono, 'codigo', true, 'modo prueba');
    return;
  }
  try {
    await enviarPlantilla(telefono, process.env.WHATSAPP_PLANTILLA_CODIGO || 'codigo_reserva', [codigo], { codigoBoton: codigo });
    await registrar(telefono, 'codigo', true);
  } catch (e) {
    await registrar(telefono, 'codigo', false, e.message);
    console.error('[WhatsApp] Error enviando código:', e.message);
    throw e;
  }
}

/**
 * Aviso del estado de la reserva (recibida / confirmada). Nunca lanza error: si falla, solo queda registrado.
 * Parámetros de la plantilla: {{1}} nombre, {{2}} estado, {{3}} sede, {{4}} cancha, {{5}} fecha, {{6}} hora, {{7}} código.
 */
async function enviarAviso(telefono, datos) {
  const plantilla = process.env.WHATSAPP_PLANTILLA_AVISO ?? 'aviso_reserva';
  const m = modo();
  if (m === 'desactivado' || !plantilla) return;
  const params = [datos.nombre, datos.estado, datos.sede, datos.cancha, datos.fecha, datos.hora, datos.codigo];
  if (m === 'prueba') {
    console.log(`[WhatsApp PRUEBA] Aviso a ${formatoInternacional(telefono)}: ${params.join(' | ')}`);
    await registrar(telefono, 'aviso', true, 'modo prueba');
    return;
  }
  try {
    await enviarPlantilla(telefono, plantilla, params);
    await registrar(telefono, 'aviso', true);
  } catch (e) {
    await registrar(telefono, 'aviso', false, e.message);
    console.error('[WhatsApp] Error enviando aviso:', e.message);
  }
}

module.exports = { modo, validarConfiguracion, verificacionActiva, enviarCodigo, enviarAviso, formatoInternacional };
