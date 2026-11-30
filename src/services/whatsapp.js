// Aviso por WhatsApp al coordinador de la sede cada vez que un cliente reserva desde la web.
// Usa la API oficial de Meta (WhatsApp Cloud API).
//
// Modos (WHATSAPP_MODO):
//   meta        -> envía de verdad. Requiere WHATSAPP_TOKEN y WHATSAPP_PHONE_ID.
//   prueba      -> no envía: escribe el mensaje en la consola del servidor (útil para probar).
//   desactivado -> no hace nada.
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
  if (m === 'meta' && (!process.env.WHATSAPP_TOKEN || !process.env.WHATSAPP_PHONE_ID)) {
    throw new Error('Para enviar WhatsApp define WHATSAPP_TOKEN y WHATSAPP_PHONE_ID');
  }
  return m;
}

/** Formato internacional que pide WhatsApp: solo dígitos, con indicativo del país. */
function formatoInternacional(tel) {
  const pais = String(process.env.WHATSAPP_PAIS || '57').replace(/\D/g, '');
  const d = String(tel || '').replace(/\D/g, '');
  if (String(tel).trim().startsWith('+')) return d;
  if (d.length === 10) return pais + d; // número nacional (ej. 300 123 4567 en Colombia)
  return d;
}

/** "3001234567, +57 310 000 0000" -> ['3001234567', '+573100000000'] (descarta lo que no parezca un celular) */
function listaNumeros(texto) {
  return String(texto || '').split(/[,;\n]/).map((t) => t.trim().replace(/[^\d+]/g, '')).filter((t) => t.replace(/\D/g, '').length >= 7);
}

async function registrar(telefono, tipo, reservaId, ok, error) {
  try {
    await db.query('INSERT INTO whatsapp_envios (telefono, tipo, reserva_id, ok, error) VALUES ($1,$2,$3,$4,$5)',
      [telefono, tipo, reservaId, ok, error ? String(error).slice(0, 500) : null]);
  } catch { /* el registro nunca debe tumbar el envío */ }
}

async function enviarPlantilla(telefono, plantilla, parametros) {
  const res = await fetch(`${API}/${encodeURIComponent(process.env.WHATSAPP_PHONE_ID)}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp', to: formatoInternacional(telefono), type: 'template',
      template: {
        name: plantilla, language: { code: process.env.WHATSAPP_IDIOMA || 'es' },
        // WhatsApp no acepta saltos de línea ni tabulaciones dentro de un parámetro
        components: [{ type: 'body', parameters: parametros.map((t) => ({ type: 'text', text: String(t ?? '-').replace(/\s+/g, ' ').trim() || '-' })) }],
      },
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`WhatsApp API ${res.status}: ${(await res.text().catch(() => '')).slice(0, 300)}`);
}

const fechaLarga = (ts) => new Date(ts.slice(0, 10) + 'T12:00:00Z')
  .toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/**
 * Avisa a los coordinadores de la sede de una nueva reserva web. Nunca lanza error:
 * si falla, queda registrado en whatsapp_envios y en la consola, y la reserva sigue normal.
 * Plantilla "nueva_reserva": {{1}} sede, {{2}} cliente, {{3}} celular, {{4}} cancha, {{5}} fecha,
 * {{6}} horario, {{7}} valor, {{8}} código, {{9}} enlace para confirmarla en el panel.
 */
async function avisarNuevaReserva(reservaId) {
  const m = modo();
  if (m === 'desactivado') return;
  try {
    const { rows: [r] } = await db.query(
      `SELECT r.id, r.codigo, r.inicio, r.fin, r.precio, cl.nombre AS cliente, cl.telefono AS cliente_tel,
              c.nombre AS cancha, c.tipo, s.nombre AS sede, s.whatsapp_avisos
       FROM reservas r JOIN clientes cl ON cl.id = r.cliente_id JOIN canchas c ON c.id = r.cancha_id
       JOIN sedes s ON s.id = c.sede_id WHERE r.id = $1`, [reservaId]
    );
    if (!r) return;
    const numeros = listaNumeros(r.whatsapp_avisos);
    if (!numeros.length) return;
    // Tope diario de mensajes: si alguien abusa de la página, no se dispara tu factura de WhatsApp.
    const { rows: [hoy] } = await db.query(`SELECT count(*)::int AS n FROM whatsapp_envios WHERE creado_en > now() - interval '24 hours'`);
    const tope = Number(process.env.WHATSAPP_MAX_DIA || 300);
    if (hoy.n >= tope) { console.warn(`[WhatsApp] Tope diario de ${tope} mensajes alcanzado; no se envía aviso de la reserva ${r.codigo}`); return; }
    // El enlace se arma SOLO con la URL configurada (nunca con datos de la petición, para evitar enlaces falsos).
    const base = (process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '');
    const params = [
      r.sede, r.cliente, '+' + formatoInternacional(r.cliente_tel), `${r.cancha} (${r.tipo === 'F5' ? 'Fútbol 5' : 'Fútbol 8'})`,
      fechaLarga(r.inicio), `${r.inicio.slice(11, 16)} a ${r.fin.slice(11, 16)}`,
      '$' + Number(r.precio).toLocaleString('es-CO', { maximumFractionDigits: 0 }), r.codigo,
      `${base}/app?r=${r.codigo}`,
    ];
    const plantilla = process.env.WHATSAPP_PLANTILLA_RESERVA || 'nueva_reserva';
    await Promise.all(numeros.map(async (tel) => {
      if (m === 'prueba') {
        console.log(`[WhatsApp PRUEBA] A coordinador ${formatoInternacional(tel)}: ${params.join(' | ')}`);
        return registrar(tel, 'nueva_reserva', r.id, true, 'modo prueba');
      }
      try {
        await enviarPlantilla(tel, plantilla, params);
        await registrar(tel, 'nueva_reserva', r.id, true);
      } catch (e) {
        console.error(`[WhatsApp] No se pudo avisar a ${tel}:`, e.message);
        await registrar(tel, 'nueva_reserva', r.id, false, e.message);
      }
    }));
  } catch (e) {
    console.error('[WhatsApp] aviso de reserva:', e.message);
  }
}

module.exports = { modo, validarConfiguracion, avisarNuevaReserva, formatoInternacional, listaNumeros };
