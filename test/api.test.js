// Pruebas de integración contra PostgreSQL real.
// Requiere TEST_DATABASE_URL (por defecto postgres://postgres@localhost:5432/canchas_test). ¡Se borra todo!
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres@localhost:5432/canchas_test';
process.env.BI_API_KEY = 'clave-bi-test';
process.env.LIMITE_RESERVAS_15MIN = '1000'; // las pruebas hacen muchas reservas desde la misma IP
process.env.APP_URL = 'https://canchas.ejemplo.com';
process.env.ADMIN_EMAIL = 'admin@test.com';
process.env.ADMIN_PASSWORD = 'admin12345';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { pool } = require('../src/db');
const { init } = require('../db/init');
const app = require('../src/app');
const { ahoraLocal } = require('../src/util');

let base, server;
const manana = (() => { const d = new Date(ahoraLocal().fecha + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); })();

async function api(method, url, { token, body, headers = {} } = {}) {
  const res = await fetch(base + url, {
    method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}
const login = async (email, password) => (await api('POST', '/api/auth/login', { body: { email, password } })).data.token;

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public; DROP SCHEMA IF EXISTS bi CASCADE;');
  await init({ demo: true, silent: true });
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server.close(); await pool.end(); });

let admin, opNorte, sedes, canchaNorte, canchaSur, reservaCodigo;

test('login y roles', async () => {
  assert.equal((await api('POST', '/api/auth/login', { body: { email: 'admin@test.com', password: 'mala' } })).status, 401);
  admin = await login('admin@test.com', 'admin12345');
  opNorte = await login('operador.norte@canchas.local', 'operador1234');
  assert.ok(admin && opNorte);
  sedes = (await api('GET', '/api/sedes', { token: admin })).data;
  assert.equal(sedes.length, 2);
  const visibles = (await api('GET', '/api/sedes', { token: opNorte })).data;
  assert.equal(visibles.length, 1);
  assert.equal((await api('GET', '/api/usuarios', { token: opNorte })).status, 403);
  assert.equal((await api('GET', '/api/reservas')).status, 401);
  const canchas = (await api('GET', '/api/canchas', { token: admin })).data;
  canchaNorte = canchas.find((c) => c.sede === 'Sede Norte' && c.tipo === 'F5');
  canchaSur = canchas.find((c) => c.sede === 'Sede Sur');
});

test('reserva pública, disponibilidad y bloqueo de solapes', async () => {
  const pub = (await api('GET', '/api/public/sedes')).data;
  assert.equal(pub.sedes.length, 2);
  const r1 = await api('POST', '/api/public/reservas', {
    body: { cancha_id: canchaNorte.id, fecha: manana, hora: '19:00', duracion: 1, nombre: 'Juan Pérez', telefono: '300 123 4567', acepta_datos: true },
  });
  assert.equal(r1.status, 201, JSON.stringify(r1.data));
  assert.equal(r1.data.estado, 'pendiente');
  assert.equal(r1.data.precio, 90000);
  reservaCodigo = r1.data.codigo;

  const choque = await api('POST', '/api/public/reservas', {
    body: { cancha_id: canchaNorte.id, fecha: manana, hora: '19:30', duracion: 1, nombre: 'Otro', telefono: '3110000000', acepta_datos: true },
  });
  assert.equal(choque.status, 409);
  const contigua = await api('POST', '/api/public/reservas', {
    body: { cancha_id: canchaNorte.id, fecha: manana, hora: '20:00', duracion: 1.5, nombre: 'Otro', telefono: '3110000000', acepta_datos: true },
  });
  assert.equal(contigua.status, 201);
  const fuera = await api('POST', '/api/public/reservas', {
    body: { cancha_id: canchaNorte.id, fecha: manana, hora: '22:30', duracion: 1, nombre: 'Otro', telefono: '3110000000', acepta_datos: true },
  });
  assert.equal(fuera.status, 400);
  const pasado = await api('POST', '/api/public/reservas', {
    body: { cancha_id: canchaNorte.id, fecha: '2020-01-01', hora: '10:00', duracion: 1, nombre: 'X', telefono: '3110000000', acepta_datos: true },
  });
  assert.equal(pasado.status, 400);

  const disp = (await api('GET', `/api/public/disponibilidad?cancha_id=${canchaNorte.id}&fecha=${manana}`)).data;
  const b = Object.fromEntries(disp.bloques.map((x) => [x.hora, x.ocupado]));
  assert.equal(b['18:30'], false);
  assert.equal(b['19:00'], true);
  assert.equal(b['21:00'], true);
  assert.equal(b['21:30'], false);

  const consulta = await api('GET', `/api/public/reservas/${reservaCodigo}?telefono=3001234567`);
  assert.equal(consulta.status, 200);
  assert.equal((await api('GET', `/api/public/reservas/${reservaCodigo}?telefono=999999999`)).status, 404);
});

test('operador gestiona reservas solo de su sede', async () => {
  const lista = (await api('GET', `/api/reservas?fecha=${manana}`, { token: opNorte })).data;
  assert.equal(lista.length, 2);
  const r = lista.find((x) => x.codigo === reservaCodigo);
  const conf = await api('PATCH', `/api/reservas/${r.id}`, { token: opNorte, body: { estado: 'confirmada', pagado: true } });
  assert.equal(conf.data.estado, 'confirmada');
  assert.equal(conf.data.pagado, true);
  const ajena = await api('POST', '/api/reservas', {
    token: opNorte, body: { cancha_id: canchaSur.id, fecha: manana, hora: '10:00', nombre: 'A', telefono: '3001111111' },
  });
  assert.equal(ajena.status, 403);
  assert.equal((await api('GET', `/api/reservas?sede_id=${canchaSur.sede_id}`, { token: opNorte })).status, 403);
  const mostrador = await api('POST', '/api/reservas', {
    token: opNorte, body: { cancha_id: canchaNorte.id, fecha: manana, hora: '10:00', duracion: 2, nombre: 'Equipo Los Pibes', telefono: '3002222222', origen: 'telefono' },
  });
  assert.equal(mostrador.status, 201);
  assert.equal(mostrador.data.estado, 'confirmada');
  assert.equal(mostrador.data.precio, 180000);
});

test('cancelación pública libera el horario', async () => {
  const c = await api('POST', `/api/public/reservas/${reservaCodigo}/cancelar`, { body: { telefono: '3001234567' } });
  assert.equal(c.status, 200);
  const otra = await api('POST', '/api/public/reservas', {
    body: { cancha_id: canchaNorte.id, fecha: manana, hora: '19:00', duracion: 1, nombre: 'Nuevo', telefono: '3003333333', acepta_datos: true },
  });
  assert.equal(otra.status, 201);
});

test('inventario: entradas, salidas, ajuste y ventas', async () => {
  const sedeNorte = canchaNorte.sede_id;
  const inv = (await api('GET', '/api/inventario', { token: opNorte })).data;
  const agua = inv.find((p) => p.sku === 'AGUA-600');
  assert.equal(agua.stock, 24);

  let m = await api('POST', '/api/inventario/movimientos', { token: opNorte, body: { sede_id: sedeNorte, producto_id: agua.producto_id, tipo: 'entrada', cantidad: 10, motivo: 'Compra proveedor' } });
  assert.equal(m.data.stock, 34);
  m = await api('POST', '/api/inventario/movimientos', { token: opNorte, body: { producto_id: agua.producto_id, tipo: 'salida', cantidad: 4, motivo: 'Botellas rotas' } });
  assert.equal(m.data.stock, 30);
  m = await api('POST', '/api/inventario/movimientos', { token: opNorte, body: { producto_id: agua.producto_id, tipo: 'salida', cantidad: 400, motivo: 'x' } });
  assert.equal(m.status, 409);
  m = await api('POST', '/api/inventario/movimientos', { token: opNorte, body: { producto_id: agua.producto_id, tipo: 'ajuste', stock_real: 28, motivo: 'Conteo cierre' } });
  assert.equal(m.data.stock, 28);
  assert.equal(m.data.cantidad, -2);

  const v = await api('POST', '/api/ventas', { token: opNorte, body: { metodo_pago: 'efectivo', items: [{ producto_id: agua.producto_id, cantidad: 3 }, { producto_id: agua.producto_id, cantidad: 2 }] } });
  assert.equal(v.status, 201, JSON.stringify(v.data));
  assert.equal(v.data.total, 15000);
  const sinStock = await api('POST', '/api/ventas', { token: opNorte, body: { metodo_pago: 'efectivo', items: [{ producto_id: agua.producto_id, cantidad: 999 }] } });
  assert.equal(sinStock.status, 409);
  let inv2 = (await api('GET', '/api/inventario', { token: opNorte })).data;
  assert.equal(inv2.find((p) => p.sku === 'AGUA-600').stock, 23);

  assert.equal((await api('POST', `/api/ventas/${v.data.id}/anular`, { token: opNorte })).status, 403);
  assert.equal((await api('POST', `/api/ventas/${v.data.id}/anular`, { token: admin })).status, 200);
  inv2 = (await api('GET', `/api/inventario?sede_id=${sedeNorte}`, { token: admin })).data;
  assert.equal(inv2.find((p) => p.sku === 'AGUA-600').stock, 28);

  const movs = (await api('GET', `/api/inventario/movimientos?desde=${ahoraLocal().fecha}`, { token: opNorte })).data;
  assert.equal(movs.length, 5);

  // Sede Sur no se afectó
  const sur = (await api('GET', `/api/inventario?sede_id=${canchaSur.sede_id}`, { token: admin })).data;
  assert.equal(sur.find((p) => p.sku === 'AGUA-600').stock, 24);
});

test('admin: nueva sede y producto se propagan al inventario', async () => {
  const s = await api('POST', '/api/sedes', { token: admin, body: { nombre: 'Sede Centro', hora_apertura: 7, hora_cierre: 24 } });
  assert.equal(s.status, 201);
  const p = await api('POST', '/api/productos', { token: admin, body: { sku: 'guantes', nombre: 'Guantes arquero', precio_venta: 50000, costo: 30000, stock_minimo: 2 } });
  assert.equal(p.status, 201);
  assert.equal(p.data.sku, 'GUANTES');
  const inv = (await api('GET', `/api/inventario?sede_id=${s.data.id}`, { token: admin })).data;
  assert.equal(inv.length, 8);
  const u = await api('POST', '/api/usuarios', { token: admin, body: { nombre: 'Ana', email: 'ana@test.com', password: 'clave12345', rol: 'operador', sede_id: s.data.id } });
  assert.equal(u.status, 201);
  const sinSede = await api('POST', '/api/usuarios', { token: admin, body: { nombre: 'B', email: 'b@test.com', password: 'clave12345', rol: 'operador' } });
  assert.equal(sinSede.status, 400);
  assert.equal((await api('POST', '/api/productos', { token: opNorte, body: { sku: 'x', nombre: 'x', precio_venta: 1 } })).status, 403);
});

test('dashboard y exportación BI', async () => {
  const d = (await api('GET', `/api/dashboard?fecha=${manana}`, { token: admin })).data;
  assert.ok(d.reservas.activas >= 3);
  assert.equal(d.por_sede.length, 3);

  assert.equal((await api('GET', '/api/bi/reservas')).status, 401);
  assert.equal((await api('GET', '/api/bi/reservas', { token: opNorte })).status, 401);
  const j = await api('GET', '/api/bi/reservas', { headers: { 'x-api-key': 'clave-bi-test' } });
  assert.equal(j.status, 200);
  assert.ok(j.data.length >= 4);
  assert.ok('sede' in j.data[0] && 'tipo_cancha' in j.data[0]);
  const csv = await api('GET', `/api/bi/ventas?format=csv&api_key=clave-bi-test&desde=${ahoraLocal().fecha}`);
  assert.equal(csv.status, 200);
  assert.match(csv.data, /venta_id,item_id,fecha_hora/);
  const inv = await api('GET', '/api/bi/inventario', { token: admin });
  assert.equal(inv.status, 200);
  assert.equal((await api('GET', '/api/bi/nada', { token: admin })).status, 404);
});

test('seguridad: sin aceptar la política de datos no se puede reservar', async () => {
  const r = await api('POST', '/api/public/reservas', {
    body: { cancha_id: canchaNorte.id, fecha: manana, hora: '08:00', duracion: 1, nombre: 'Sin permiso', telefono: '3009998888' },
  });
  assert.equal(r.status, 400);
  const { rows } = await pool.query("SELECT acepto_datos_en FROM clientes WHERE telefono = '3001234567'");
  assert.ok(rows[0].acepto_datos_en, 'debe quedar la fecha de aceptación');
});

test('seguridad: desactivar, cambiar sede o contraseña cierra la sesión al instante', async () => {
  const sedes2 = (await api('GET', '/api/sedes', { token: admin })).data;
  const norte = sedes2.find((s) => s.nombre === 'Sede Norte'); const sur = sedes2.find((s) => s.nombre === 'Sede Sur');
  const u = (await api('POST', '/api/usuarios', { token: admin, body: { nombre: 'Temporal', email: 'temp@test.com', password: 'clave12345', rol: 'operador', sede_id: norte.id } })).data;
  let tok = await login('temp@test.com', 'clave12345');
  assert.equal((await api('GET', '/api/reservas', { token: tok })).status, 200);
  // editar solo el nombre NO cierra la sesión
  await api('PUT', `/api/usuarios/${u.id}`, { token: admin, body: { nombre: 'Temporal 2', email: 'temp@test.com', rol: 'operador', sede_id: norte.id } });
  assert.equal((await api('GET', '/api/reservas', { token: tok })).status, 200);
  // cambiar de sede SÍ
  await api('PUT', `/api/usuarios/${u.id}`, { token: admin, body: { nombre: 'Temporal 2', email: 'temp@test.com', rol: 'operador', sede_id: sur.id } });
  assert.equal((await api('GET', '/api/reservas', { token: tok })).status, 401);
  tok = await login('temp@test.com', 'clave12345');
  assert.equal((await api('GET', `/api/reservas?sede_id=${sur.id}`, { token: tok })).status, 200);
  // cambiar su contraseña: el token viejo muere, el nuevo funciona
  const cp = await api('POST', '/api/auth/password', { token: tok, body: { actual: 'clave12345', nueva: 'nuevaClave99' } });
  assert.equal(cp.status, 200);
  assert.equal((await api('GET', '/api/reservas', { token: tok })).status, 401);
  assert.equal((await api('GET', '/api/reservas', { token: cp.data.token })).status, 200);
  // desactivar
  await api('PUT', `/api/usuarios/${u.id}`, { token: admin, body: { nombre: 'Temporal 2', email: 'temp@test.com', rol: 'operador', sede_id: sur.id, activo: false } });
  assert.equal((await api('GET', '/api/reservas', { token: cp.data.token })).status, 401);
  assert.equal((await api('POST', '/api/auth/login', { body: { email: 'temp@test.com', password: 'nuevaClave99' } })).status, 401);
  // un token alterado no sirve
  assert.equal((await api('GET', '/api/reservas', { token: admin.slice(0, -2) + 'xx' })).status, 401);
});

test('seguridad: historial de cambios de la reserva', async () => {
  const lista = (await api('GET', `/api/reservas?fecha=${manana}`, { token: opNorte })).data;
  const r = lista.find((x) => x.codigo === reservaCodigo);
  const h = (await api('GET', `/api/reservas/${r.id}/historial`, { token: opNorte })).data;
  const textos = h.map((x) => `${x.usuario}: ${x.detalle}`);
  assert.ok(textos.some((t) => t.startsWith('Cliente (web): web')), textos.join(' | '));
  assert.ok(textos.some((t) => t.includes('Operador Sede Norte: pendiente → confirmada')), textos.join(' | '));
  assert.ok(textos.some((t) => t.includes('Cobrada (efectivo)')), textos.join(' | '));
  assert.ok(textos.some((t) => t.includes('cancelada (por el cliente desde la web)')));
  const sur = lista[0] && (await api('GET', '/api/canchas', { token: admin })).data.find((c) => c.sede === 'Sede Sur');
  const rs = (await api('POST', '/api/reservas', { token: admin, body: { cancha_id: sur.id, fecha: manana, hora: '12:00', nombre: 'Z', telefono: '3004445555' } })).data;
  assert.equal((await api('GET', `/api/reservas/${rs.id}/historial`, { token: opNorte })).status, 403);
  const bi = await api('GET', '/api/bi/historial', { token: admin });
  assert.equal(bi.status, 200);
  assert.ok(bi.data.length >= 4);
});

test('seguridad: encabezados del navegador', async () => {
  const res = await fetch(base + '/');
  assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  const apiRes = await fetch(base + '/api/public/sedes');
  assert.equal(apiRes.headers.get('cache-control'), 'no-store');
  const html = await (await fetch(base + '/reservar')).text();
  assert.doesNotMatch(html, /<script>|onclick=/, 'no debe haber scripts en línea (los bloquearía la CSP)');
});

// ------------------- Aviso por WhatsApp al coordinador de la sede -------------------
const wa = require('../src/services/whatsapp');
const pasadoManana = () => { const d = new Date(ahoraLocal().fecha + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 2); return d.toISOString().slice(0, 10); };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const avisosDe = async (codigo) => (await pool.query(
  `SELECT e.telefono, e.ok FROM whatsapp_envios e JOIN reservas r ON r.id = e.reserva_id WHERE r.codigo = $1 ORDER BY e.telefono`, [codigo])).rows;

test('whatsapp: cada reserva web avisa a los coordinadores de su sede', async () => {
  const sedes2 = (await api('GET', '/api/sedes', { token: admin })).data;
  const norte = sedes2.find((x) => x.nombre === 'Sede Norte');
  const mal = await api('PUT', `/api/sedes/${norte.id}`, { token: admin, body: { ...norte, whatsapp_avisos: 'llamar a Pedro' } });
  assert.equal(mal.status, 400);
  const ok = await api('PUT', `/api/sedes/${norte.id}`, { token: admin, body: { ...norte, whatsapp_avisos: '310 555 0001, +57 310 555 0002' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.whatsapp_avisos, '310 555 0001, +57 310 555 0002');
  // el número del coordinador no se publica en la página de clientes
  assert.doesNotMatch(JSON.stringify((await api('GET', '/api/public/sedes')).data), /5550001/);

  const r = await api('POST', '/api/public/reservas', { body: { cancha_id: canchaNorte.id, fecha: pasadoManana(), hora: '18:00', duracion: 1, nombre: 'Laura Díaz', telefono: '3157778899', acepta_datos: true } });
  assert.equal(r.status, 201);
  assert.equal(r.data.estado, 'pendiente');
  await esperar(300);
  const env = await avisosDe(r.data.codigo);
  assert.deepEqual(env.map((e) => e.telefono), ['+573105550002', '3105550001']);
  assert.ok(env.every((e) => e.ok));

  // la Sede Sur no tiene coordinador configurado: no se envía nada
  const sur = await api('POST', '/api/public/reservas', { body: { cancha_id: canchaSur.id, fecha: pasadoManana(), hora: '18:00', duracion: 1, nombre: 'Sin aviso', telefono: '3157770000', acepta_datos: true } });
  await esperar(300);
  assert.equal((await avisosDe(sur.data.codigo)).length, 0);

  // las reservas que crea el propio personal no generan aviso
  const mostr = await api('POST', '/api/reservas', { token: opNorte, body: { cancha_id: canchaNorte.id, fecha: pasadoManana(), hora: '08:00', nombre: 'Mostrador', telefono: '3157771111' } });
  await esperar(300);
  assert.equal((await avisosDe(mostr.data.codigo)).length, 0);

  // modo desactivado: no envía
  process.env.WHATSAPP_MODO = 'desactivado';
  try {
    const d = await api('POST', '/api/public/reservas', { body: { cancha_id: canchaNorte.id, fecha: pasadoManana(), hora: '20:00', duracion: 1, nombre: 'Off', telefono: '3157772222', acepta_datos: true } });
    await esperar(300);
    assert.equal((await avisosDe(d.data.codigo)).length, 0);
  } finally { delete process.env.WHATSAPP_MODO; }
});

test('whatsapp: el coordinador ve "por confirmar", abre el enlace y confirma', async () => {
  const lista = (await api('GET', '/api/reservas/por-confirmar', { token: opNorte })).data;
  const laura = lista.find((x) => x.cliente === 'Laura Díaz');
  assert.ok(laura, 'la reserva web aparece en la lista por confirmar');
  assert.ok(lista.every((x) => x.estado === 'pendiente' && x.sede === 'Sede Norte'));
  // enlace del mensaje: /app?r=CODIGO
  const porCodigo = await api('GET', `/api/reservas/codigo/${laura.codigo.toLowerCase()}`, { token: opNorte });
  assert.equal(porCodigo.status, 200);
  assert.equal(porCodigo.data.cliente_telefono, '3157778899');
  const opSur = await login('operador.sur@canchas.local', 'operador1234');
  assert.equal((await api('GET', `/api/reservas/codigo/${laura.codigo}`, { token: opSur })).status, 403);
  assert.ok(!(await api('GET', '/api/reservas/por-confirmar', { token: opSur })).data.some((x) => x.codigo === laura.codigo));
  await api('PATCH', `/api/reservas/${laura.id}`, { token: opNorte, body: { estado: 'confirmada' } });
  const despues = (await api('GET', '/api/reservas/por-confirmar', { token: opNorte })).data;
  assert.ok(!despues.some((x) => x.id === laura.id));
});

test('whatsapp: formato de números y configuración', () => {
  assert.equal(wa.formatoInternacional('3001234567'), '573001234567');
  assert.equal(wa.formatoInternacional('+34600111222'), '34600111222');
  assert.deepEqual(wa.listaNumeros('300 123 4567; +57 310-000-0000, 12'), ['3001234567', '+573100000000']);
  const env = { ...process.env };
  try {
    process.env.WHATSAPP_MODO = 'meta'; delete process.env.WHATSAPP_TOKEN;
    assert.throws(() => wa.validarConfiguracion(), /WHATSAPP_TOKEN/);
    delete process.env.WHATSAPP_MODO; process.env.NODE_ENV = 'production';
    assert.equal(wa.modo(), 'desactivado');
  } finally { process.env = env; }
});

// ------------------- Hallazgos de la prueba de intrusión (no deben volver) -------------------
test('pentest: sin secretos ni claves por defecto', async () => {
  const crypto = require('crypto');
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const h = b64({ alg: 'HS256', typ: 'JWT' }); const p = b64({ id: 1, v: 0, exp: Math.floor(Date.now() / 1000) + 600 });
  const forjado = `${h}.${p}.${crypto.createHmac('sha256', 'dev-secret-cambiar').update(`${h}.${p}`).digest('base64url')}`;
  assert.equal((await api('GET', '/api/usuarios', { token: forjado })).status, 401, 'un token firmado con el antiguo secreto fijo no debe servir');
  const env = { ...process.env };
  try {
    process.env.NODE_ENV = 'production';
    await assert.rejects(require('../db/init').init({ demo: true, silent: true }), /datos demo/);
  } finally { process.env = env; }
});

test('pentest: CSV sin fórmulas ejecutables', async () => {
  await api('POST', '/api/public/reservas', { body: { cancha_id: canchaSur.id, fecha: manana, hora: '21:00', duracion: 1, nombre: '=HYPERLINK("http://evil.example","x")', telefono: '3008887777', acepta_datos: true } });
  const csv = await api('GET', '/api/bi/reservas?format=csv', { headers: { 'x-api-key': 'clave-bi-test' } });
  assert.doesNotMatch(csv.data, /(^|,)"?=HYPERLINK/m);
  assert.match(csv.data, /'=HYPERLINK/);
});

test('pentest: límites de abuso en reservas, ventas y login', async () => {
  const lejos = new Date(Date.now() + 400 * 86400e3).toISOString().slice(0, 10);
  assert.equal((await api('POST', '/api/public/reservas', { body: { cancha_id: canchaSur.id, fecha: lejos, hora: '10:00', duracion: 1, nombre: 'Lejos', telefono: '3008880000', acepta_datos: true } })).status, 400);
  const estados = [];
  for (const h of ['08:00', '09:00', '10:00', '11:00']) {
    estados.push((await api('POST', '/api/public/reservas', { body: { cancha_id: canchaSur.id, fecha: manana, hora: h, duracion: 1, nombre: 'Acaparador', telefono: '3008881111', acepta_datos: true } })).status);
  }
  assert.deepEqual(estados, [201, 201, 201, 429], 'máximo 3 pendientes por celular');
  assert.equal((await api('POST', '/api/ventas', { token: opNorte, body: { metodo_pago: 'efectivo', items: [{ producto_id: 1, cantidad: 99999999999 }] } })).status, 400);
  assert.equal((await api('POST', '/api/productos', { token: admin, body: { sku: 'CARO', nombre: 'x', precio_venta: 1e15 } })).status, 400);
  // límite por cuenta: 10 fallos aunque cambie la IP
  let ultimo;
  for (let i = 0; i < 11; i++) ultimo = await api('POST', '/api/auth/login', { body: { email: 'operador.sur@canchas.local', password: 'mala' + i } });
  assert.equal(ultimo.status, 429);
});

// ------------------- v1.3: tarifas por franja, contenido y cobro de reservas -------------------
const proximo = (diaIsoBuscado) => { // próxima fecha (desde pasado mañana) que cae en ese día ISO
  const d = new Date(ahoraLocal().fecha + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 2);
  while (((d.getUTCDay() + 6) % 7) + 1 !== diaIsoBuscado) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

test('tarifas: precios por día y franja, horarios cerrados y validaciones', async () => {
  const sur = canchaSur; // Fútbol 5, precio base 90.000
  const base = { sede_id: sur.sede_id, tipo: 'F5' };
  assert.equal((await api('POST', '/api/tarifas', { token: opNorte, body: { ...base, dias: [1], desde: '08:00', hasta: '10:00', precio_hora: 1 } })).status, 403);
  let r = await api('POST', '/api/tarifas', { token: admin, body: { ...base, nombre: 'Valle', dias: [1, 2, 3, 4, 5], desde: '08:00', hasta: '17:00', precio_hora: 70000 } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal(r.data.dias_texto, 'Lun–Vie');
  assert.equal((await api('POST', '/api/tarifas', { token: admin, body: { ...base, nombre: 'Pico', dias: [1, 2, 3, 4, 5], desde: '17:00', hasta: '23:00', precio_hora: 110000 } })).status, 201);
  assert.equal((await api('POST', '/api/tarifas', { token: admin, body: { ...base, nombre: 'Finde', dias: [6, 7], desde: '09:00', hasta: '21:00', precio_hora: 120000 } })).status, 201);
  // cruce con una franja existente
  r = await api('POST', '/api/tarifas', { token: admin, body: { ...base, dias: [5, 6], desde: '16:00', hasta: '18:00', precio_hora: 1 } });
  assert.equal(r.status, 409); assert.match(r.data.error, /Se cruza/);
  // fuera del horario general de la sede (8 a 23)
  assert.equal((await api('POST', '/api/tarifas', { token: admin, body: { ...base, tipo: 'F8', dias: [1], desde: '06:00', hasta: '09:00', precio_hora: 1 } })).status, 400);
  assert.equal((await api('POST', '/api/tarifas', { token: admin, body: { ...base, dias: [1], desde: '08:15', hasta: '09:00', precio_hora: 1 } })).status, 400);

  const lunes = proximo(1); const sabado = proximo(6);
  // disponibilidad: precio por bloque y cerrado fuera de franja (sábado antes de las 9)
  const dl = (await api('GET', `/api/public/disponibilidad?cancha_id=${sur.id}&fecha=${lunes}`)).data;
  assert.equal(dl.bloques.find((b) => b.hora === '16:30').precio_hora, 70000);
  assert.equal(dl.bloques.find((b) => b.hora === '17:00').precio_hora, 110000);
  const ds = (await api('GET', `/api/public/disponibilidad?cancha_id=${sur.id}&fecha=${sabado}`)).data;
  assert.equal(ds.bloques.find((b) => b.hora === '08:30').cerrado, true);
  assert.equal(ds.bloques.find((b) => b.hora === '21:00').cerrado, true);
  // reserva que cruza la franja: 16:00–18:00 = 1h a 70.000 + 1h a 110.000
  r = await api('POST', '/api/reservas', { token: admin, body: { cancha_id: sur.id, fecha: lunes, hora: '16:00', duracion: 2, nombre: 'Cruce de franja', telefono: '3207770001' } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal(r.data.precio, 180000);
  r = await api('POST', '/api/reservas', { token: admin, body: { cancha_id: sur.id, fecha: sabado, hora: '10:00', duracion: 1.5, nombre: 'Fin de semana', telefono: '3207770002' } });
  assert.equal(r.data.precio, 180000);
  // fuera de franja: sábado 8:00 no se puede
  r = await api('POST', '/api/public/reservas', { body: { cancha_id: sur.id, fecha: sabado, hora: '08:00', duracion: 1, nombre: 'Temprano', telefono: '3207770003', acepta_datos: true } });
  assert.equal(r.status, 400); assert.match(r.data.error, /franjas/);
  // F8 de la misma sede no tiene franjas: sigue con precio base y horario general
  const f8 = (await api('GET', '/api/canchas', { token: admin })).data.find((c) => c.sede === 'Sede Sur' && c.tipo === 'F8');
  r = await api('POST', '/api/reservas', { token: admin, body: { cancha_id: f8.id, fecha: sabado, hora: '08:00', duracion: 1, nombre: 'Base', telefono: '3207770004' } });
  assert.equal(r.data.precio, 160000);
  // la página pública muestra el precio "desde"
  const pub = (await api('GET', '/api/public/sedes')).data.sedes.find((s) => s.nombre === 'Sede Sur');
  const c5 = pub.canchas.find((c) => c.id === sur.id);
  assert.equal(c5.precio_desde, 70000); assert.equal(c5.con_franjas, true);
  // editar y eliminar
  const lista = (await api('GET', `/api/tarifas?sede_id=${sur.sede_id}`, { token: opNorte })).status;
  assert.equal(lista, 403, 'el operador de otra sede no ve las tarifas de esta');
  const t = (await api('GET', `/api/tarifas?sede_id=${sur.sede_id}`, { token: admin })).data.find((x) => x.nombre === 'Finde');
  assert.equal((await api('PUT', `/api/tarifas/${t.id}`, { token: admin, body: { ...base, nombre: 'Finde', dias: [6, 7], desde: '08:00', hasta: '22:00', precio_hora: 125000 } })).status, 200);
  assert.equal((await api('DELETE', `/api/tarifas/${t.id}`, { token: admin })).status, 200);
});

test('contenido: marca, color, imágenes y permisos', async () => {
  const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
  const subir = (tipo, cuerpo, mime, token = admin, extra = '') => fetch(`${base}/api/contenido/imagenes?tipo=${tipo}${extra}`, {
    method: 'POST', headers: { 'content-type': mime, authorization: `Bearer ${token}` }, body: cuerpo });
  assert.equal((await api('GET', '/api/contenido', { token: opNorte })).status, 403);
  assert.equal((await subir('logo', PNG, 'image/png', opNorte)).status, 403);
  // color muy claro: rechazado (el texto blanco no se leería)
  const cuerpo = { nombre: 'Golazo FC', eslogan: 'Tu cancha', color: '#ffee88', whatsapp: '+57 300 111 2222', instagram: '@golazo', servicios: [{ icono: '💡', titulo: 'Luz LED', texto: 'De noche' }], responsable_datos: { razon_social: 'Golazo SAS', nit: '900.1' } };
  assert.equal((await api('PUT', '/api/contenido', { token: admin, body: cuerpo })).status, 400);
  assert.equal((await api('PUT', '/api/contenido', { token: admin, body: { ...cuerpo, color: 'rojo' } })).status, 400);
  assert.equal((await api('PUT', '/api/contenido', { token: admin, body: { ...cuerpo, color: '#1D4ED8' } })).status, 200);
  // imágenes: SVG y archivos falsos rechazados; PNG real aceptado
  assert.equal((await subir('logo', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'image/png')).status, 400);
  assert.equal((await subir('logo', Buffer.from('<svg/>'), 'image/svg+xml')).status, 400);
  let res = await subir('logo', PNG, 'image/png'); assert.equal(res.status, 201);
  const logo = await res.json();
  res = await subir('logo', PNG, 'image/png'); const logo2 = await res.json();
  assert.equal((await fetch(`${base}/media/${logo.id}`)).status, 404, 'el logo anterior se reemplaza');
  res = await subir('cancha', PNG, 'image/png', admin, `&cancha_id=${canchaNorte.id}`); assert.equal(res.status, 201);
  assert.equal((await subir('cancha', PNG, 'image/png', admin, '&cancha_id=999999')).status, 404);
  const media = await fetch(`${base}/media/${logo2.id}`);
  assert.equal(media.headers.get('content-type'), 'image/png');
  assert.match(media.headers.get('cache-control'), /immutable/);
  // lo público refleja la configuración
  const pub = (await api('GET', '/api/public/contenido')).data;
  assert.equal(pub.nombre, 'Golazo FC'); assert.equal(pub.color, '#1d4ed8'); assert.equal(pub.whatsapp, '573001112222');
  assert.equal(pub.instagram, 'golazo'); assert.equal(pub.logo_url, `/media/${logo2.id}`);
  assert.equal(pub.responsable_datos.razon_social, 'Golazo SAS');
  assert.ok(pub.galeria.length >= 1 && pub.galeria[0].foto.startsWith('/media/'), 'sin galería propia se usan las fotos de las canchas');
  const sedes = (await api('GET', '/api/public/sedes')).data.sedes;
  assert.equal(sedes.find((s) => s.nombre === 'Sede Norte').canchas.find((c) => c.id === canchaNorte.id).fotos.length, 1);
  assert.equal((await api('DELETE', `/api/contenido/imagenes/${logo2.id}`, { token: admin })).status, 200);
  assert.equal((await api('GET', '/api/public/contenido')).data.logo_url, null);
});

test('ventas: cobro de reservas con método de pago y caja unificada', async () => {
  const fecha = ahoraLocal().fecha;
  const hoy = (await api('GET', `/api/ventas/resumen?desde=${fecha}`, { token: opNorte })).data;
  const antes = hoy.canchas.total;
  // una reserva de Norte para cobrar
  const rv = (await api('GET', `/api/reservas?fecha=${manana}`, { token: opNorte })).data.find((x) => !x.pagado && x.estado !== 'cancelada');
  assert.equal((await api('PATCH', `/api/reservas/${rv.id}`, { token: opNorte, body: { pagado: true, metodo_pago: 'bitcoin' } })).status, 400);
  const p = await api('PATCH', `/api/reservas/${rv.id}`, { token: opNorte, body: { pagado: true, metodo_pago: 'transferencia' } });
  assert.equal(p.status, 200); assert.equal(p.data.metodo_pago, 'transferencia'); assert.ok(p.data.pagado_en);
  const r2 = (await api('GET', `/api/ventas/resumen?desde=${fecha}`, { token: opNorte })).data;
  assert.equal(r2.canchas.total, antes + rv.precio);
  assert.ok(r2.reservas_cobradas.some((x) => x.id === rv.id));
  assert.ok(r2.por_metodo.find((m) => m.metodo_pago === 'transferencia').canchas >= rv.precio);
  assert.equal(r2.total, r2.productos.total + r2.canchas.total);
  // aislamiento: el operador no ve la caja de otra sede
  assert.equal((await api('GET', `/api/ventas/resumen?desde=${fecha}&sede_id=${canchaSur.sede_id}`, { token: opNorte })).status, 403);
  // por cobrar (día del partido)
  const pc = (await api('GET', `/api/ventas/resumen?desde=${manana}`, { token: opNorte })).data;
  assert.ok(!pc.reservas_por_cobrar.some((x) => x.id === rv.id));
  // anular el cobro lo saca de la caja
  await api('PATCH', `/api/reservas/${rv.id}`, { token: opNorte, body: { pagado: false } });
  const r3 = (await api('GET', `/api/ventas/resumen?desde=${fecha}`, { token: opNorte })).data;
  assert.equal(r3.canchas.total, antes);
  // BI: ingresos unificados
  await api('PATCH', `/api/reservas/${rv.id}`, { token: opNorte, body: { pagado: true, metodo_pago: 'efectivo' } });
  assert.equal((await api('POST', '/api/ventas', { token: opNorte, body: { metodo_pago: 'tarjeta', items: [{ producto_id: 3, cantidad: 1 }] } })).status, 201);
  const r4 = (await api('GET', `/api/ventas/resumen?desde=${fecha}`, { token: opNorte })).data;
  assert.ok(r4.productos.total > 0 && r4.total === r4.productos.total + r4.canchas.total);
  const bi = await api('GET', `/api/bi/ingresos?desde=${fecha}`, { token: admin });
  assert.equal(bi.status, 200);
  assert.ok(bi.data.some((x) => x.concepto === 'cancha') && bi.data.some((x) => x.concepto === 'producto'));
});

test('rango de fechas en inicio y ventas', async () => {
  const h = ahoraLocal().fecha;
  const hace6 = (() => { const d = new Date(h + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 6); return d.toISOString().slice(0, 10); })();
  const dia = (await api('GET', `/api/ventas/resumen?desde=${h}&hasta=${h}`, { token: admin })).data;
  const semana = (await api('GET', `/api/ventas/resumen?desde=${hace6}&hasta=${h}`, { token: admin })).data;
  assert.equal(semana.por_dia.length, 7);
  assert.equal(semana.por_dia.at(-1).fecha, h);
  assert.ok(semana.total >= dia.total);
  assert.equal(semana.por_dia.reduce((s, x) => s + x.total, 0), semana.total, 'el desglose por día suma el total');
  // el listado de ventas respeta el rango
  const lista = (await api('GET', `/api/ventas?desde=${hace6}&hasta=${h}`, { token: admin })).data;
  assert.ok(lista.length >= (await api('GET', `/api/ventas?desde=${h}`, { token: admin })).data.length);
  // tablero por rango (y compatibilidad con ?fecha=)
  const d1 = (await api('GET', `/api/dashboard?fecha=${manana}`, { token: admin })).data;
  const d2 = (await api('GET', `/api/dashboard?desde=${h}&hasta=${manana}`, { token: admin })).data;
  assert.equal(d2.desde, h); assert.equal(d2.hasta, manana);
  assert.ok(d2.reservas.activas >= d1.reservas.activas);
  // validaciones
  assert.equal((await api('GET', `/api/ventas/resumen?desde=${h}&hasta=${hace6}`, { token: admin })).status, 400);
  assert.equal((await api('GET', '/api/dashboard?desde=2024-01-01&hasta=2026-01-01', { token: admin })).status, 400);
  assert.equal((await api('GET', `/api/ventas/resumen?desde=${hace6}&hasta=${h}&sede_id=${canchaSur.sede_id}`, { token: opNorte })).status, 403);
});
