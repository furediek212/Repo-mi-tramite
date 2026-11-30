// Pruebas de integración contra PostgreSQL real.
// Requiere TEST_DATABASE_URL (por defecto postgres://postgres@localhost:5432/canchas_test). ¡Se borra todo!
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres@localhost:5432/canchas_test';
process.env.BI_API_KEY = 'clave-bi-test';
process.env.LIMITE_RESERVAS_15MIN = '1000'; // las pruebas hacen muchas reservas desde la misma IP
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
/** Reserva web completa: crea y, si pide código de WhatsApp, lo verifica con el código de prueba. */
async function reservarWeb(body) {
  const r = await api('POST', '/api/public/reservas', { body });
  if (r.status !== 201 || !r.data.requiere_verificacion) return r;
  const v = await api('POST', `/api/public/reservas/${r.data.codigo}/verificar`, { body: { telefono: body.telefono, otp: r.data.codigo_prueba } });
  return { status: v.status === 200 ? 201 : v.status, data: { ...r.data, ...v.data } };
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
  const r1 = await reservarWeb({ cancha_id: canchaNorte.id, fecha: manana, hora: '19:00', duracion: 1, nombre: 'Juan Pérez', telefono: '300 123 4567', acepta_datos: true });
  assert.equal(r1.status, 201, JSON.stringify(r1.data));
  assert.equal(r1.data.estado, 'pendiente');
  assert.equal(r1.data.precio, 90000);
  reservaCodigo = r1.data.codigo;

  const choque = await api('POST', '/api/public/reservas', {
    body: { cancha_id: canchaNorte.id, fecha: manana, hora: '19:30', duracion: 1, nombre: 'Otro', telefono: '3110000000', acepta_datos: true },
  });
  assert.equal(choque.status, 409);
  const contigua = await reservarWeb({ cancha_id: canchaNorte.id, fecha: manana, hora: '20:00', duracion: 1.5, nombre: 'Otro', telefono: '3110000000', acepta_datos: true });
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
  const otra = await reservarWeb({ cancha_id: canchaNorte.id, fecha: manana, hora: '19:00', duracion: 1, nombre: 'Nuevo', telefono: '3003333333', acepta_datos: true });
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
  assert.ok(textos.some((t) => t.includes('celular verificado por WhatsApp')), textos.join(' | '));
  assert.ok(textos.some((t) => t.includes('Operador Sede Norte: pendiente → confirmada')), textos.join(' | '));
  assert.ok(textos.some((t) => t.includes('Marcada como pagada')));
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

// ------------------------- Verificación por WhatsApp -------------------------
const wa = require('../src/services/whatsapp');
const pasado = () => new Date(Date.now() + 2 * 86400e3).toISOString().slice(0, 10); // pasado mañana (agenda limpia)
const reservaBase = (hora, telefono) => ({ cancha_id: canchaNorte.id, fecha: pasado(), hora, duracion: 1, nombre: 'Cliente WA', telefono, acepta_datos: true });
const estadoDe = async (codigo) => (await pool.query('SELECT estado FROM reservas WHERE codigo = $1', [codigo])).rows[0].estado;

test('whatsapp: la reserva aparta el horario hasta escribir el código correcto', async () => {
  const r = await api('POST', '/api/public/reservas', { body: reservaBase('09:00', '3201110001') });
  assert.equal(r.status, 201);
  assert.equal(r.data.estado, 'sin_verificar');
  assert.equal(r.data.requiere_verificacion, true);
  assert.equal(r.data.telefono_oculto, '••• 0001');
  assert.match(r.data.codigo_prueba, /^\d{6}$/);
  // el horario queda ocupado mientras tanto
  const choque = await api('POST', '/api/public/reservas', { body: reservaBase('09:00', '3201110002') });
  assert.equal(choque.status, 409);
  // el código no se guarda en claro
  const { rows } = await pool.query('SELECT codigo_hash FROM reservas_verificacion v JOIN reservas r ON r.id = v.reserva_id WHERE r.codigo = $1', [r.data.codigo]);
  assert.notEqual(rows[0].codigo_hash, r.data.codigo_prueba);
  const malo = String((Number(r.data.codigo_prueba) + 1) % 1e6).padStart(6, '0');
  const mal = await api('POST', `/api/public/reservas/${r.data.codigo}/verificar`, { body: { telefono: '3201110001', otp: malo } });
  assert.equal(mal.status, 400);
  assert.match(mal.data.error, /Te quedan 4 intentos/);
  // otro número no puede verificar esta reserva
  assert.equal((await api('POST', `/api/public/reservas/${r.data.codigo}/verificar`, { body: { telefono: '3009990000', otp: r.data.codigo_prueba } })).status, 404);
  const ok = await api('POST', `/api/public/reservas/${r.data.codigo}/verificar`, { body: { telefono: '3201110001', otp: r.data.codigo_prueba } });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.estado, 'pendiente');
  // doble clic: no falla
  assert.equal((await api('POST', `/api/public/reservas/${r.data.codigo}/verificar`, { body: { telefono: '3201110001', otp: r.data.codigo_prueba } })).status, 200);
  await new Promise((res) => setTimeout(res, 200));
  const avisos = await pool.query("SELECT count(*)::int AS n FROM whatsapp_envios WHERE telefono = '3201110001' AND tipo = 'aviso'");
  assert.equal(avisos.rows[0].n, 1, 'debe enviarse el aviso de reserva recibida');
});

test('whatsapp: si no se escribe el código a tiempo, el horario se libera', async () => {
  const r = await api('POST', '/api/public/reservas', { body: reservaBase('10:00', '3201110003') });
  await pool.query(`UPDATE reservas_verificacion SET expira_en = now() - interval '1 second'
    WHERE reserva_id = (SELECT id FROM reservas WHERE codigo = $1)`, [r.data.codigo]);
  const disp = (await api('GET', `/api/public/disponibilidad?cancha_id=${canchaNorte.id}&fecha=${pasado()}`)).data;
  assert.equal(disp.bloques.find((b) => b.hora === '10:00').ocupado, false);
  assert.equal(await estadoDe(r.data.codigo), 'expirada');
  const tarde = await api('POST', `/api/public/reservas/${r.data.codigo}/verificar`, { body: { telefono: '3201110003', otp: r.data.codigo_prueba } });
  assert.equal(tarde.status, 410);
  const otro = await reservarWeb(reservaBase('10:00', '3201110004'));
  assert.equal(otro.status, 201, 'otro cliente puede tomar el horario liberado');
});

test('whatsapp: 5 códigos errados anulan la reserva', async () => {
  const r = await api('POST', '/api/public/reservas', { body: reservaBase('11:00', '3201110005') });
  let ultimo;
  for (let i = 0; i < 5; i++) ultimo = await api('POST', `/api/public/reservas/${r.data.codigo}/verificar`, { body: { telefono: '3201110005', otp: '000000' === r.data.codigo_prueba ? '111111' : '000000' } });
  assert.equal(ultimo.status, 429);
  assert.equal(await estadoDe(r.data.codigo), 'expirada');
});

test('whatsapp: reenvío con espera, código nuevo invalida el anterior', async () => {
  const tel = '3201110006';
  const r = await api('POST', '/api/public/reservas', { body: reservaBase('12:00', tel) });
  const pronto = await api('POST', `/api/public/reservas/${r.data.codigo}/reenviar`, { body: { telefono: tel } });
  assert.equal(pronto.status, 429);
  assert.match(pronto.data.error, /Espera \d+ segundos/);
  await pool.query(`UPDATE reservas_verificacion SET ultimo_envio = now() - interval '2 minutes' WHERE reserva_id = (SELECT id FROM reservas WHERE codigo = $1)`, [r.data.codigo]);
  const nuevo = await api('POST', `/api/public/reservas/${r.data.codigo}/reenviar`, { body: { telefono: tel } });
  assert.equal(nuevo.status, 200);
  if (nuevo.data.codigo_prueba !== r.data.codigo_prueba) {
    assert.equal((await api('POST', `/api/public/reservas/${r.data.codigo}/verificar`, { body: { telefono: tel, otp: r.data.codigo_prueba } })).status, 400);
  }
  assert.equal((await api('POST', `/api/public/reservas/${r.data.codigo}/verificar`, { body: { telefono: tel, otp: nuevo.data.codigo_prueba } })).status, 200);
});

test('whatsapp: un número aparta un solo horario y tiene tope de códigos por hora', async () => {
  const tel = '3201110007';
  const a = await api('POST', '/api/public/reservas', { body: reservaBase('13:00', tel) });
  const b = await api('POST', '/api/public/reservas', { body: reservaBase('14:00', tel) });
  assert.equal(b.status, 201);
  assert.equal(await estadoDe(a.data.codigo), 'expirada', 'la reserva anterior sin verificar se libera');
  // "corregir mi número": cancelar una sin verificar está permitido aunque falten pocas horas
  assert.equal((await api('POST', `/api/public/reservas/${b.data.codigo}/cancelar`, { body: { telefono: tel } })).status, 200);
  await pool.query("INSERT INTO whatsapp_envios (telefono, tipo, ok) SELECT '3201110008', 'codigo', true FROM generate_series(1,5)");
  const tope = await api('POST', '/api/public/reservas', { body: reservaBase('15:00', '3201110008') });
  assert.equal(tope.status, 429);
});

test('whatsapp: el operador ve la reserva sin verificar y al confirmarla se avisa al cliente', async () => {
  const tel = '3201110009';
  const r = await api('POST', '/api/public/reservas', { body: reservaBase('16:00', tel) });
  const lista = (await api('GET', `/api/reservas?fecha=${pasado()}`, { token: opNorte })).data;
  const x = lista.find((y) => y.codigo === r.data.codigo);
  assert.equal(x.estado, 'sin_verificar');
  await api('POST', `/api/public/reservas/${r.data.codigo}/verificar`, { body: { telefono: tel, otp: r.data.codigo_prueba } });
  const conf = await api('PATCH', `/api/reservas/${x.id}`, { token: opNorte, body: { estado: 'confirmada' } });
  assert.equal(conf.status, 200);
  await new Promise((res) => setTimeout(res, 200));
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM whatsapp_envios WHERE telefono = $1 AND tipo = 'aviso'", [tel]);
  assert.equal(rows[0].n, 2, 'aviso de recibida + aviso de confirmada');
  const dash = (await api('GET', `/api/dashboard?fecha=${pasado()}`, { token: opNorte })).data;
  assert.ok(dash.reservas.activas >= 1);
});

test('whatsapp: modo desactivado, formato de número y reglas de producción', async () => {
  process.env.WHATSAPP_MODO = 'desactivado';
  try {
    const r = await api('POST', '/api/public/reservas', { body: reservaBase('17:00', '3201110010') });
    assert.equal(r.status, 201);
    assert.equal(r.data.estado, 'pendiente');
    assert.equal(r.data.requiere_verificacion, false);
  } finally { delete process.env.WHATSAPP_MODO; }
  assert.equal(wa.formatoInternacional('3001234567'), '573001234567');
  assert.equal(wa.formatoInternacional('+34600111222'), '34600111222');
  const env = { ...process.env };
  try {
    process.env.NODE_ENV = 'production'; process.env.WHATSAPP_MODO = 'prueba';
    assert.throws(() => wa.validarConfiguracion(), /no está permitido en producción/);
    process.env.WHATSAPP_MODO = 'meta'; delete process.env.WHATSAPP_TOKEN;
    assert.throws(() => wa.validarConfiguracion(), /WHATSAPP_TOKEN/);
    delete process.env.WHATSAPP_MODO;
    assert.equal(wa.modo(), 'desactivado');
  } finally { process.env = env; }
});
