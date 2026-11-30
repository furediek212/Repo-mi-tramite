require('dotenv').config({ quiet: true });
const app = require('./app');
const { init } = require('../db/init');
const wa = require('./services/whatsapp');
const { expirarVencidas } = require('./services/verificacion');

const PORT = Number(process.env.PORT || 3000);

// Al arrancar aplica el esquema (idempotente): no hay que correr migraciones a mano.
const modoWhatsapp = wa.validarConfiguracion();
init()
  .then(() => {
    app.listen(PORT, () => console.log(`Canchas Control escuchando en http://localhost:${PORT} · WhatsApp: ${modoWhatsapp}`));
    if (modoWhatsapp === 'desactivado') console.warn('⚠ Verificación por WhatsApp DESACTIVADA: las reservas web no piden código (ver README).');
    // Cada minuto libera los horarios apartados cuyo código de WhatsApp venció.
    setInterval(() => expirarVencidas().catch((e) => console.error('expirarVencidas:', e.message)), 60 * 1000).unref();
  })
  .catch((e) => { console.error('No se pudo inicializar la base de datos:', e.message); process.exit(1); });
