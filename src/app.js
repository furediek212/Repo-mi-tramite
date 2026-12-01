const path = require('path');
const express = require('express');
const { requiereLogin } = require('./auth');
const { HttpError } = require('./util');

const app = express();
app.disable('x-powered-by');
// Solo se confía en X-Forwarded-For cuando hay un proxy delante (Render, Nginx...). Sin proxy, un atacante
// podría inventar su IP en esa cabecera y saltarse los límites de intentos.
const trustProxy = process.env.TRUST_PROXY ?? (process.env.RENDER ? '1' : 'false');
app.set('trust proxy', /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy === 'true');
app.use(express.json({ limit: '200kb' }));
// Encabezados de seguridad para el navegador.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",                 // solo nuestros archivos .js: bloquea código inyectado
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",            // nadie puede meter la app dentro de otra página
].join('; ');
app.use((req, res, next) => {
  res.set('Content-Security-Policy', CSP);
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.set('Cross-Origin-Opener-Policy', 'same-origin');
  if (process.env.NODE_ENV === 'production') res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  // Las respuestas de la API (datos de clientes, ventas...) nunca se guardan en caché.
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
  next();
});

app.get('/api/health', (_req, res) => res.json({ ok: true }));
const contenido = require('./routes/contenido');
app.use('/api/public', require('./routes/publico'));
app.use('/api/public', contenido.publico);
app.use('/media', contenido.media);
app.use('/api/contenido', contenido.admin);
app.use('/api/auth', require('./routes/auth'));
app.use('/api/bi', require('./routes/bi'));

// Todo lo siguiente requiere sesión de empleado.
app.use('/api', requiereLogin, require('./routes/config'));
app.use('/api/reservas', requiereLogin, require('./routes/reservas'));
app.use('/api/inventario', requiereLogin, require('./routes/inventario').router);
app.use('/api/ventas', requiereLogin, require('./routes/ventas'));
app.use('/api/dashboard', requiereLogin, require('./routes/dashboard'));
app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Ruta no encontrada')));

const pub = path.join(__dirname, '..', 'public');
app.use(express.static(pub, { extensions: ['html'] }));

// Manejo de errores uniforme: { error: "mensaje" }
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido' });
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Error interno del servidor' : err.message });
});

module.exports = app;
