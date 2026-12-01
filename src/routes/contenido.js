// Módulo de contenido: marca (nombre, logo, color), textos de la página, datos legales e imágenes.
// Las imágenes se guardan en PostgreSQL: no se pierden al reiniciar el servidor (Render) y entran en los respaldos.
const express = require('express');
const fs = require('fs');
const path = require('path');
const db = require('../db');
const { wrap, HttpError, texto, entero } = require('../util');
const { requiereLogin, requiereAdmin } = require('../auth');

const MAX_BYTES = 3 * 1024 * 1024;          // el panel comprime las fotos antes de subirlas
const MAX_POR_TIPO = { galeria: 30, cancha: 10 };
const CLAVE = 'contenido';

// Valores por defecto: los de public/home.json (lo que se edite en el panel tiene prioridad)
function porDefecto() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'public', 'home.json'), 'utf8')); } catch { return {}; }
}

/** Detecta el tipo real por los primeros bytes (no se confía en lo que diga el navegador). SVG no se acepta. */
function tipoImagen(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** El color principal lleva texto blanco encima: se exige contraste suficiente (WCAG ≥ 3:1). */
function contrasteConBlanco(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const L = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return 1.05 / (L + 0.05);
}

async function contenidoActual() {
  const base = porDefecto();
  const { rows } = await db.query('SELECT valor FROM configuracion WHERE clave = $1', [CLAVE]);
  const guardado = rows[0]?.valor || {};
  const { rows: imgs } = await db.query(
    `SELECT i.id, i.tipo, i.cancha_id, i.titulo, i.orden, i.bytes, c.nombre AS cancha, s.nombre AS sede
     FROM imagenes i LEFT JOIN canchas c ON c.id = i.cancha_id LEFT JOIN sedes s ON s.id = c.sede_id
     ORDER BY i.tipo, i.orden, i.id`
  );
  const url = (i) => `/media/${i.id}`;
  const logo = imgs.find((i) => i.tipo === 'logo');
  const portada = imgs.find((i) => i.tipo === 'portada');
  const galeria = imgs.filter((i) => i.tipo === 'galeria');
  const fotosCanchas = imgs.filter((i) => i.tipo === 'cancha');
  return {
    nombre: guardado.nombre ?? base.nombre ?? 'Canchas de fútbol',
    eslogan: guardado.eslogan ?? base.eslogan ?? '',
    color: guardado.color ?? base.color ?? '#15803d',
    whatsapp: guardado.whatsapp ?? base.whatsapp ?? '',
    instagram: guardado.instagram ?? base.instagram ?? '',
    facebook: guardado.facebook ?? base.facebook ?? '',
    servicios: guardado.servicios ?? base.servicios ?? [],
    responsable_datos: guardado.responsable_datos ?? base.responsable_datos ?? {},
    logo_url: logo ? url(logo) : null,
    portada_url: portada ? url(portada) : (base.portada ? '/' + base.portada.replace(/^\/+/, '') : null),
    // Galería de la página de inicio: las fotos subidas; si no hay, las de las canchas; si tampoco, las de ejemplo
    galeria: galeria.length ? galeria.map((i) => ({ foto: url(i), titulo: i.titulo || '' }))
      : fotosCanchas.length ? fotosCanchas.map((i) => ({ foto: url(i), titulo: i.titulo || `${i.cancha} · ${i.sede}` }))
        : (base.galeria || []).map((g) => ({ foto: '/' + String(g.foto).replace(/^\/+/, ''), titulo: g.titulo || '' })),
    _imagenes: imgs,
  };
}

// ----------------------------- Público -----------------------------
const publico = express.Router();
publico.get('/contenido', wrap(async (_req, res) => {
  const { _imagenes, ...c } = await contenidoActual();
  res.set('Cache-Control', 'no-cache');
  res.json(c);
}));

const media = express.Router();
media.get('/:id', wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(404, 'No encontrada');
  const { rows } = await db.query('SELECT mime, datos FROM imagenes WHERE id = $1', [id]);
  if (!rows[0]) throw new HttpError(404, 'No encontrada');
  res.set('Content-Type', rows[0].mime);
  // Cada imagen nueva recibe un id nuevo: se puede guardar en caché indefinidamente
  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  res.set('Content-Security-Policy', "default-src 'none'; sandbox");
  res.send(rows[0].datos);
}));

// ----------------------------- Administración -----------------------------
const admin = express.Router();
admin.use(requiereLogin, requiereAdmin);

admin.get('/', wrap(async (_req, res) => {
  const c = await contenidoActual();
  const { _imagenes, ...resto } = c;
  res.json({ ...resto, imagenes: _imagenes.map((i) => ({ ...i, url: `/media/${i.id}` })) });
}));

admin.put('/', wrap(async (req, res) => {
  const b = req.body || {};
  const color = String(b.color || '').toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(color)) throw new HttpError(400, 'Color inválido (formato #RRGGBB)');
  if (contrasteConBlanco(color) < 3) throw new HttpError(400, 'Ese color es muy claro: el texto blanco no se leería. Elige un tono más oscuro.');
  const red = (v, campo) => texto(v, campo, { requerido: false, max: 80 })?.replace(/^@/, '') || '';
  const servicios = Array.isArray(b.servicios) ? b.servicios.slice(0, 12).map((s) => ({
    icono: texto(s.icono, 'ícono', { requerido: false, max: 8 }) || '⚽',
    titulo: texto(s.titulo, 'título del servicio', { max: 60 }),
    texto: texto(s.texto, 'texto del servicio', { requerido: false, max: 160 }) || '',
  })) : [];
  const rd = b.responsable_datos || {};
  const valor = {
    nombre: texto(b.nombre, 'nombre del negocio', { max: 60 }),
    eslogan: texto(b.eslogan, 'eslogan', { requerido: false, max: 200 }) || '',
    color,
    whatsapp: String(b.whatsapp || '').replace(/\D/g, '').slice(0, 15),
    instagram: red(b.instagram, 'Instagram'),
    facebook: red(b.facebook, 'Facebook'),
    servicios,
    responsable_datos: {
      razon_social: texto(rd.razon_social, 'razón social', { requerido: false, max: 120 }) || '',
      nit: texto(rd.nit, 'NIT', { requerido: false, max: 30 }) || '',
      email: texto(rd.email, 'email de datos personales', { requerido: false, max: 120 }) || '',
      direccion: texto(rd.direccion, 'dirección', { requerido: false, max: 160 }) || '',
      telefono: texto(rd.telefono, 'teléfono', { requerido: false, max: 30 }) || '',
    },
  };
  await db.query(
    `INSERT INTO configuracion (clave, valor, actualizado_por) VALUES ($1, $2, $3)
     ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado_en = now(), actualizado_por = EXCLUDED.actualizado_por`,
    [CLAVE, valor, req.user.id]
  );
  res.json({ ok: true });
}));

// Subir imagen: el cuerpo es el archivo (image/jpeg, image/png o image/webp). ?tipo=logo|portada|galeria|cancha&cancha_id=&titulo=
admin.post('/imagenes', express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: MAX_BYTES }), wrap(async (req, res) => {
  const tipo = String(req.query.tipo || '');
  if (!['logo', 'portada', 'galeria', 'cancha'].includes(tipo)) throw new HttpError(400, 'tipo de imagen inválido');
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'Envía una imagen JPG, PNG o WEBP');
  const mime = tipoImagen(req.body);
  if (!mime) throw new HttpError(400, 'El archivo no es una imagen JPG, PNG o WEBP válida');
  const canchaId = tipo === 'cancha' ? entero(req.query.cancha_id, 'cancha_id') : null;
  if (canchaId) {
    const { rowCount } = await db.query('SELECT 1 FROM canchas WHERE id = $1', [canchaId]);
    if (!rowCount) throw new HttpError(404, 'Cancha no encontrada');
  }
  const titulo = texto(req.query.titulo, 'título', { requerido: false, max: 80 });
  const nueva = await db.tx(async (c) => {
    if (tipo === 'logo' || tipo === 'portada') await c.query('DELETE FROM imagenes WHERE tipo = $1', [tipo]); // solo una
    else {
      const { rows: [n] } = await c.query(
        'SELECT count(*)::int AS n, COALESCE(max(orden), 0) AS orden FROM imagenes WHERE tipo = $1 AND cancha_id IS NOT DISTINCT FROM $2',
        [tipo, canchaId]
      );
      if (n.n >= MAX_POR_TIPO[tipo]) throw new HttpError(400, `Máximo ${MAX_POR_TIPO[tipo]} fotos ${tipo === 'cancha' ? 'por cancha' : 'en la galería'}`);
      req.orden = n.orden + 1;
    }
    const { rows } = await c.query(
      `INSERT INTO imagenes (tipo, cancha_id, titulo, orden, mime, datos, bytes, creado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, tipo, cancha_id, titulo, orden, bytes`,
      [tipo, canchaId, titulo, req.orden || 0, mime, req.body, req.body.length, req.user.id]
    );
    return rows[0];
  });
  res.status(201).json({ ...nueva, url: `/media/${nueva.id}` });
}));

admin.put('/imagenes/:id', wrap(async (req, res) => {
  const b = req.body || {};
  const { rows } = await db.query(
    'UPDATE imagenes SET titulo = $1, orden = COALESCE($2, orden) WHERE id = $3 RETURNING id, titulo, orden',
    [texto(b.titulo, 'título', { requerido: false, max: 80 }), b.orden === undefined ? null : entero(b.orden, 'orden', { min: 0 }), entero(req.params.id, 'id')]
  );
  if (!rows[0]) throw new HttpError(404, 'Imagen no encontrada');
  res.json(rows[0]);
}));

admin.delete('/imagenes/:id', wrap(async (req, res) => {
  const { rowCount } = await db.query('DELETE FROM imagenes WHERE id = $1', [entero(req.params.id, 'id')]);
  if (!rowCount) throw new HttpError(404, 'Imagen no encontrada');
  res.json({ ok: true });
}));

module.exports = { publico, admin, media, tipoImagen, contrasteConBlanco };
